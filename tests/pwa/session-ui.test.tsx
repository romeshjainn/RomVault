// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SyncStatus as SyncStatusValue } from "@/lib/sync/types";

const mocks = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), warning: vi.fn(), dismiss: vi.fn() }),
  sync: {
    phase: "ready" as "ready" | "loading" | "error",
    status: { state: "idle", pending: 0, failed: 0, offlineReady: false } as SyncStatusValue,
    undecryptable: 0,
    conflicts: 0,
    recentConflicts: [] as { id: string; collection: string; winner: "local" | "server"; preserved: boolean }[],
    sessionEnded: false,
    userId: "8d0f6a3e-2b1c-4e5f-9a7b-1c2d3e4f5a6b",
    engine: null,
    syncNow: vi.fn(async () => undefined),
    retry: vi.fn(async () => undefined),
  },
  signOut: vi.fn(async () => ({ error: null })),
  cleanup: vi.fn(async () => ({ removed: true, keptPendingChanges: 0 })),
}));

vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("@/lib/vault-store", () => ({ useVaultSync: () => mocks.sync }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { signOut: mocks.signOut } }) }));
vi.mock("@/lib/sync/sign-out-cleanup", () => ({ clearLocalDataOnSignOut: mocks.cleanup }));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

const { SyncStatus, syncIndicatorState } = await import("@/components/layout/sync-status");
const { VaultSyncIndicator, conflictNoticeText } = await import("@/components/layout/vault-sync-indicator");
const { VaultContent } = await import("@/components/layout/vault-content");
const { offlineFilesMessage } = await import("@/components/offline/offline-files-row");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const base: SyncStatusValue = { state: "idle", pending: 0, failed: 0, offlineReady: false };

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
  mocks.toast.mockClear();
  mocks.sync.phase = "ready";
  mocks.sync.status = base;
  mocks.sync.sessionEnded = false;
  mocks.sync.conflicts = 0;
  mocks.sync.recentConflicts = [];
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("session ended indicator", () => {
  it("maps auth and revoked sessions to a sign-in state that calls the session handler", () => {
    expect(syncIndicatorState({ ...base, state: "error", errorCode: "session_revoked" }, true)).toBe("session");
    expect(syncIndicatorState({ ...base, state: "error", errorCode: "auth" }, true)).toBe("session");
    const onRetry = vi.fn();
    const onSessionEnded = vi.fn();
    const status: SyncStatusValue = { ...base, state: "error", errorCode: "session_revoked", error: "Your session ended." };
    act(() => root.render(<SyncStatus status={status} onRetry={onRetry} onSessionEnded={onSessionEnded} />));
    const button = host.querySelector("button")!;
    expect(button.getAttribute("aria-label")).toContain("Sign in again");
    expect(button.getAttribute("aria-label")).toContain("Select to sign in again.");
    expect(host.querySelector('[role="status"]')!.textContent).toBe("Sign in again");
    act(() => button.click());
    expect(onSessionEnded).toHaveBeenCalledTimes(1);
    expect(onRetry).not.toHaveBeenCalled();
  });

  it("replaces the vault with a session-ended screen whose button signs out locally", async () => {
    mocks.sync.sessionEnded = true;
    mocks.sync.status = { ...base, state: "error", errorCode: "session_revoked" };
    const replace = vi.fn();
    Object.defineProperty(window, "location", { value: { ...window.location, replace }, configurable: true });
    act(() => root.render(<VaultContent>{<p>secret content</p>}</VaultContent>));
    expect(host.textContent).not.toContain("secret content");
    expect(host.textContent).toContain("Your session ended");
    const button = [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Sign in again"))!;
    await act(async () => button.click());
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/login?signedOut=1"));
    expect(mocks.cleanup).toHaveBeenCalledWith(expect.objectContaining({ userId: mocks.sync.userId }));
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("shows the expired variant when the initial load failed with an auth error", () => {
    mocks.sync.phase = "error";
    mocks.sync.status = { ...base, state: "error", errorCode: "auth" };
    act(() => root.render(<VaultContent>{<p>content</p>}</VaultContent>));
    expect(host.textContent).toContain("Your session expired");
  });
});

describe("conflict notices", () => {
  it("words notices by outcome and never promises a recovery path the app doesn't offer", () => {
    expect(conflictNoticeText([{ id: "a", collection: "notes", winner: "local", preserved: true }])).toEqual({
      title: "An item was edited on two devices",
      description: "The newer edit, made on this device, was kept.",
    });
    expect(conflictNoticeText([{ id: "a", collection: "notes", winner: "server", preserved: true }])).toEqual({
      title: "An item was edited on two devices",
      description: "The newer edit, made on another device, was kept and replaced the change made here.",
    });
    expect(
      conflictNoticeText([
        { id: "a", collection: "notes", winner: "local", preserved: true },
        { id: "b", collection: "notes", winner: "local", preserved: true },
      ]).description,
    ).toBe("The newer edits, made on this device, were kept.");
    expect(
      conflictNoticeText([
        { id: "a", collection: "notes", winner: "server", preserved: false },
        { id: "b", collection: "notes", winner: "local", preserved: true },
      ]),
    ).toEqual({ title: "2 items were edited on two devices", description: "Vault kept the most recent edit of each item." });
  });

  it("asks to check a balance only when another device replaced it", () => {
    const text = (collection: "bankAccounts" | "notes", winner: "local" | "server") => conflictNoticeText([{ id: "a", collection, winner, preserved: true }]).description;
    expect(text("bankAccounts", "server")).toContain("Check that the balance includes your recent entries.");
    expect(text("bankAccounts", "local")).not.toContain("Check that");
    expect(text("notes", "server")).not.toContain("Check that");
  });

  it("toasts once per new batch of conflicts", () => {
    act(() => root.render(<VaultSyncIndicator />));
    expect(mocks.toast).not.toHaveBeenCalled();
    mocks.sync.conflicts = 1;
    mocks.sync.recentConflicts = [{ id: "a", collection: "notes", winner: "server", preserved: true }];
    act(() => root.render(<VaultSyncIndicator />));
    expect(mocks.toast).toHaveBeenCalledWith("An item was edited on two devices", expect.objectContaining({ id: "vault-sync-conflict" }));
    act(() => root.render(<VaultSyncIndicator />));
    expect(mocks.toast).toHaveBeenCalledTimes(1);
  });
});

describe("offline file messages", () => {
  const result = { downloaded: 0, verified: 0, repaired: 0, removed: 0, failures: [], aborted: false, stoppedForQuota: false };
  it("explains quota, partial and integrity failures", () => {
    expect(offlineFilesMessage({ ...result, downloaded: 2, stoppedForQuota: true, failures: [{ id: "x", reason: "quota" }] })).toMatchObject({
      tone: "error",
      title: "This device ran out of space",
    });
    expect(offlineFilesMessage({ ...result, failures: [{ id: "x", reason: "integrity" }] }).description).toContain("integrity check");
    expect(offlineFilesMessage({ ...result, downloaded: 3 })).toMatchObject({ tone: "success" });
    expect(offlineFilesMessage({ ...result, aborted: true, verified: 1 })).toMatchObject({ tone: "warning", title: "Download stopped" });
  });
});
