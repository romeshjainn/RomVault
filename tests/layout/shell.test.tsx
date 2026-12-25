// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VaultState } from "@/lib/vault-store";
import { vaultState } from "../dashboard/fixtures";
import { note } from "../relations/fixtures";

const mocks = vi.hoisted(() => ({ state: null as unknown as VaultState, pathname: "/", desktop: false, sync: {} as Record<string, unknown> }));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined, prefetch: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/vault-store", () => ({ useVault: () => mocks.state, useVaultSync: () => mocks.sync }));
vi.mock("@/components/offline/session-ended", () => ({ useSignInAgain: () => ({ signInAgain: () => undefined }) }));
vi.mock("@/components/offline/install-app-button", () => ({ InstallAppButton: () => null }));
vi.mock("@/lib/diagnostics/error-log", () => ({ logError: () => undefined }));
vi.mock("@/lib/ota/updater", () => ({ markBootFailed: () => undefined }));

const { BottomTabBar } = await import("@/components/layout/bottom-tab-bar");
const { SidebarNav } = await import("@/components/layout/sidebar-nav");
const { AppSidebar } = await import("@/components/layout/app-sidebar");
const { SettingsSkeleton } = await import("@/components/layout/settings-skeleton");
const { SyncStatus } = await import("@/components/layout/sync-status");
const { VaultSyncIndicator } = await import("@/components/layout/vault-sync-indicator");
const { default: AppError } = await import("@/app/(app)/error");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

const reminder = (id: string, date: string) => ({ id, title: id, date, files: [], urls: [], notify: false, createdAt: date, updatedAt: date });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 29, 12, 0, 0));
  mocks.pathname = "/";
  mocks.desktop = false;
  mocks.state = vaultState();
  localStorage.clear();
  window.matchMedia = ((query: string) => ({
    matches: mocks.desktop,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  vi.useRealTimers();
});

async function render(node: React.ReactNode) {
  await act(async () => root.render(node));
}

describe("More tab", () => {
  it("shows a labelled due count and lists Bills & dates first", async () => {
    mocks.state = vaultState({}, { reminders: [reminder("late", "2026-11-20"), reminder("today", "2026-11-29"), reminder("later", "2027-03-01")] } as unknown as Partial<VaultState>);
    await render(<BottomTabBar />);
    const more = container.querySelector<HTMLButtonElement>('nav button[aria-label^="More"]')!;
    expect(more.getAttribute("aria-label")).toBe("More, 2 reminders due");
    await act(async () => more.click());
    const first = document.querySelector('[role="dialog"] nav a')!;
    expect(first.getAttribute("href")).toBe("/notes/dates");
    expect(first.textContent).toContain("2 reminders due");
  });

  it("has no badge when nothing is due", async () => {
    await render(<BottomTabBar />);
    expect(container.querySelector('nav button[aria-label^="More"]')).toBeNull();
    expect(container.querySelector("nav button")?.textContent).toBe("More");
  });
});

describe("sidebar", () => {
  it("counts wallets and investments on Money and keeps Home first", async () => {
    mocks.state = vaultState({}, { holdings: [{ id: "h1" }, { id: "h2" }] } as unknown as Partial<VaultState>);
    await render(<SidebarNav />);
    expect(container.querySelector('a[href="/money"]')!.textContent).toBe("Money2");
    expect(container.querySelector("nav a")!.getAttribute("href")).toBe("/");
  });

  it("ignores Ctrl+B while the sidebar is not on screen", async () => {
    await render(<AppSidebar />);
    const press = () => act(async () => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "b", ctrlKey: true })));
    await press();
    expect(localStorage.getItem("vault-sidebar-collapsed")).toBeNull();
    mocks.desktop = true;
    await press();
    expect(localStorage.getItem("vault-sidebar-collapsed")).toBe("1");
  });
});

describe("sync pill on a phone", () => {
  it("opens the details instead of syncing, then syncs from the button", async () => {
    const onRetry = vi.fn();
    await render(<SyncStatus status={{ state: "idle", pending: 2, failed: 0, offlineReady: false }} onRetry={onRetry} />);
    await act(async () => container.querySelector("button")!.click());
    expect(onRetry).not.toHaveBeenCalled();
    const details = document.querySelector('[role="dialog"]')!;
    expect(details.textContent).toContain("2 changes waiting to sync.");
    expect(details.textContent).toContain("Not synced on this device yet");
    expect(details.querySelector("a")!.getAttribute("href")).toBe("/settings/data");
    await act(async () => details.querySelector("button")!.click());
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("sync review", () => {
  const conflict = { id: "n1", collection: "notes", winner: "remote", preserved: true } as const;

  it("lists sync problems in the pill until they are dismissed", async () => {
    mocks.desktop = true;
    mocks.state = vaultState({ notes: [note("n1", { title: "Goa trip" })] });
    mocks.sync = { phase: "ready", status: { state: "idle", pending: 0, failed: 0, offlineReady: false }, undecryptable: 2, conflicts: 1, recentConflicts: [conflict], syncNow: vi.fn(async () => undefined) };
    await render(<VaultSyncIndicator />);
    const pill = container.querySelector("button")!;
    expect(pill.getAttribute("aria-label")).toContain("2 to review.");
    await act(async () => pill.click());

    const list = document.querySelector('[aria-label="Needs review"]')!;
    expect(list.textContent).toContain("2 items couldn't be opened");
    expect(list.querySelector('[aria-label="Open Goa trip"]')!.getAttribute("href")).toBe("/notes?id=n1");

    await act(async () => list.querySelector<HTMLButtonElement>('[aria-label="Dismiss Goa trip"]')!.click());
    expect(list.textContent).not.toContain("Goa trip");
    await act(async () => list.querySelector("button")!.click());
    expect(document.querySelector('[aria-label="Needs review"]')).toBeNull();
    expect(pill.getAttribute("aria-label")).not.toContain("to review");
  });
});

describe("settings skeleton", () => {
  it("shows the list on the settings page and the section on a section page", async () => {
    mocks.pathname = "/settings";
    await render(<SettingsSkeleton />);
    const [list, section] = [...container.firstElementChild!.children];
    expect(list.classList.contains("hidden")).toBe(false);
    expect(section.classList.contains("hidden")).toBe(true);
    mocks.pathname = "/settings/about";
    await render(<SettingsSkeleton key="section" />);
    const [hiddenList, shownSection] = [...container.firstElementChild!.children];
    expect(hiddenList.classList.contains("hidden")).toBe(true);
    expect(shownSection.classList.contains("hidden")).toBe(false);
  });
});

describe("app error", () => {
  it("offers Reload for a failed chunk and Try again otherwise", async () => {
    const retry = vi.fn();
    await render(<AppError error={new Error("Failed to load chunk /_next/static/chunks/a.js")} retry={retry} />);
    expect(container.querySelector("button")!.textContent).toBe("Reload");
    await render(<AppError error={new Error("boom")} retry={retry} />);
    expect(container.querySelector("button")!.textContent).toBe("Try again");
    await act(async () => container.querySelector("button")!.click());
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
