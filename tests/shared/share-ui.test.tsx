// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryCache } from "@/lib/query/query-cache";
import { QueryCacheProvider } from "@/lib/query/use-query";
import type { OwnerShare } from "@/lib/sharing/client";
import type { Share, VaultDocument } from "@/lib/types";

const mocks = vi.hoisted(() => ({
  createShareLink: vi.fn(),
  fetchOwnerShares: vi.fn(),
  revokeShareLink: vi.fn(),
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));

const vault = vi.hoisted(() => {
  type State = { shares: Share[]; documents: VaultDocument[] };
  let state: State = { shares: [], documents: [] };
  const listeners = new Set<() => void>();
  const set = (next: State) => {
    state = next;
    listeners.forEach((fn) => fn());
  };
  const actions = {
    save: (_key: "shares", item: Share) =>
      set({ ...state, shares: state.shares.some((s) => s.id === item.id) ? state.shares.map((s) => (s.id === item.id ? item : s)) : [item, ...state.shares] }),
    revokeShare: async (id: string) => {
      await mocks.revokeShareLink(id);
      set({
        ...state,
        shares: state.shares.map((s) => (s.id === id && s.status === "active" ? { ...s, status: "revoked", endedAt: new Date().toISOString() } : s)),
      });
    },
  };
  return {
    reset: (next: State) => set(next),
    get: () => state,
    subscribe: (fn: () => void) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    actions,
  };
});

vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("@/lib/vault-store", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    useVault: () => {
      const state = useSyncExternalStore(vault.subscribe, vault.get, vault.get);
      return { vehicles: [], ...state, preferences: { maskByDefault: true }, actions: vault.actions };
    },
  };
});
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/vault/session-provider", () => ({
  useVaultSession: () => ({ userId: "user-1", status: "unlocked", getVaultKey: () => ({}) as CryptoKey }),
}));
vi.mock("@/lib/sharing/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sharing/client")>()),
  createShareLink: mocks.createShareLink,
  fetchOwnerShares: mocks.fetchOwnerShares,
  revokeShareLink: mocks.revokeShareLink,
}));

const { ShareDocumentSheet } = await import("@/components/documents/share-document-sheet");
const { SharedView } = await import("@/components/shared/shared-view");
const { ShareRequestError } = await import("@/lib/sharing/client");

const NOW = new Date(2026, 10, 28, 12, 0, 0).getTime();
const SHARE_ID = "4d7c3a8e-2b1f-4f6a-9c0d-1e2f3a4b5c6d";
const SECRET_URL = "https://vault.example/s/TOKEN123#k=FRAGMENTKEY";

const doc: VaultDocument = {
  id: "doc-test",
  type: "aadhaar",
  title: "Test Aadhaar",
  holder: "Test Holder",
  number: "1234",
  issuer: "UIDAI",
  values: {},
  customFields: [],
  files: [],
  updatedAt: "2026-11-01T00:00:00",
};

let container: HTMLDivElement;
let root: Root;
const body = () => document.body.textContent ?? "";

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function setValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function buttonByText(text: string) {
  const el = [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
  if (!el) throw new Error(`missing button ${text}`);
  return el;
}

function click(el: Element) {
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

function input(id: string) {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as HTMLInputElement;
}

const localShare: Share = {
  id: "s-1",
  link: {
    id: "s-1",
    url: SECRET_URL,
    createdAt: new Date(NOW - 86_400_000).toISOString(),
    expiresAt: new Date(NOW + 3 * 86_400_000).toISOString(),
    allowDownload: false,
    views: 0,
    recipient: "Bank KYC desk",
  },
  documentIds: [doc.id],
  status: "active",
  activity: [],
};

function serverShare(overrides: Partial<OwnerShare> = {}): OwnerShare {
  return {
    id: "s-1",
    createdAt: new Date(NOW - 86_400_000).toISOString(),
    expiresAt: new Date(NOW + 3 * 86_400_000).toISOString(),
    revokedAt: null,
    allowDownload: false,
    maxViews: null,
    viewCount: 7,
    hasPassword: false,
    activity: [{ id: 11, action: "viewed", device: "Firefox on Linux", at: new Date(NOW - 3_600_000).toISOString() }],
    ...overrides,
  };
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
  window.HTMLElement.prototype.scrollIntoView = () => undefined;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  for (const fn of [mocks.createShareLink, mocks.fetchOwnerShares, mocks.revokeShareLink, mocks.toast.success, mocks.toast.error])
    fn.mockReset();
  vault.reset({ shares: [localShare], documents: [doc] });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("ShareDocumentSheet", () => {
  async function renderSheet() {
    await act(async () =>
      root.render(
        <ShareDocumentSheet documents={[doc]} open onOpenChange={() => undefined} />
      )
    );
    await flush();
  }

  it("creates a real link with protection options, then shows the result with a key warning", async () => {
    mocks.fetchOwnerShares.mockResolvedValue([]);
    mocks.createShareLink.mockResolvedValue({
      id: SHARE_ID,
      url: SECRET_URL,
      expiresAt: new Date(NOW + 86_400_000).toISOString(),
      allowDownload: false,
      maxViews: 5,
    });
    await renderSheet();

    click(buttonByText("Extra protectionOff"));
    setValue(input("share-password"), "short");
    expect(body()).toContain("Use at least 8 characters.");
    expect(input("share-password").getAttribute("aria-invalid")).toBe("true");
    click(buttonByText("Create link"));
    await flush();
    expect(mocks.createShareLink).not.toHaveBeenCalled();
    expect(document.activeElement?.id).toBe("share-password");

    setValue(input("share-password"), "correct horse battery");
    expect(document.body.querySelector('[role="meter"]')).toBeTruthy();
    setValue(input("share-max-views"), "5x");
    expect(input("share-max-views").value).toBe("5");
    setValue(input("share-recipient"), "HR at Acme");

    click(buttonByText("Create link"));
    await flush();

    expect(mocks.createShareLink).toHaveBeenCalledTimes(1);
    const args = mocks.createShareLink.mock.calls[0][0];
    expect(args).toMatchObject({ userId: "user-1", allowDownload: false, maxViews: 5, password: "correct horse battery", fileIds: [] });
    expect(args.documents).toEqual([doc]);
    expect(args.expiresAt.getTime()).toBe(NOW + 86_400_000);
    expect(JSON.stringify(args)).not.toContain("HR at Acme");

    expect(body()).toContain("Link ready");
    expect(body()).toContain("For HR at Acme");
    expect(body()).toContain("vault.example/s/TOKEN123");
    expect(body()).not.toContain("FRAGMENTKEY");
    expect(document.body.querySelector('[role="note"]')?.textContent).toMatch(/includes the key[\s\S]*password in a separate message/);
    expect(body()).toContain("5 views");
    expect(document.getElementById("share-password")).toBeNull();
    expect(body()).not.toContain("correct horse battery");
    click(document.body.querySelector('[aria-label="Show link password"]')!);
    expect(body()).toContain("correct horse battery");
    expect(document.body.querySelector('[aria-label="Copy link password"]')).toBeTruthy();
    expect(JSON.stringify(vault.get())).not.toContain("correct horse battery");
    expect(mocks.toast.success).toHaveBeenCalledWith("Share link created");

    click(buttonByText("Create another link"));
    expect(buttonByText("Extra protection5 views").getAttribute("aria-expanded")).toBe("true");
    expect(input("share-password").value).toBe("");
    expect(input("share-recipient").value).toBe("HR at Acme");
  });

  it("shows rate-limit and server errors without creating a link", async () => {
    mocks.fetchOwnerShares.mockResolvedValue([]);
    mocks.createShareLink.mockRejectedValue(new ShareRequestError("rate_limited"));
    await renderSheet();

    click(buttonByText("Create link"));
    await flush();

    const alert = document.body.querySelector('[role="alert"]');
    expect(alert?.textContent).toMatch(/too quickly/);
    expect(buttonByText("Create link").disabled).toBe(false);
    expect(mocks.toast.error).toHaveBeenCalled();
  });

  it("shares only the files that are selected and uploaded", async () => {
    mocks.fetchOwnerShares.mockResolvedValue([]);
    mocks.createShareLink.mockResolvedValue({ id: SHARE_ID, url: SECRET_URL, expiresAt: new Date(NOW + 86_400_000).toISOString(), allowDownload: false, maxViews: null });
    const uploadedA = { id: "11111111-1111-4111-8111-111111111111", name: "front.png", kind: "image" as const, sizeKb: 10, sizeBytes: 10_240, sha256: "a".repeat(64), wrappedKey: { v: 1 as const, iv: "iv", ct: "ct" } };
    const uploadedB = { ...uploadedA, id: "22222222-2222-4222-8222-222222222222", name: "back.png" };
    const pendingFile = { id: "f", name: "a.pdf", kind: "pdf" as const, sizeKb: 10 };
    await act(async () =>
      root.render(
        <ShareDocumentSheet
          documents={[{ ...doc, files: [uploadedA, uploadedB, pendingFile] }]}
          open
          onOpenChange={() => undefined}
         
        />
      )
    );
    await flush();
    expect(body()).toMatch(/can.t be included yet/);
    expect(body()).toContain("Not uploaded yet");
    expect(input("share-file-f").disabled).toBe(true);
    expect(input("share-file-f").checked).toBe(false);
    expect(input(`share-file-${uploadedA.id}`).checked).toBe(true);
    expect(body()).toContain("Edits you make later won't show up in this link.");

    click(input(`share-file-${uploadedB.id}`));
    expect(input(`share-file-${uploadedB.id}`).checked).toBe(false);
    click(buttonByText("Create link"));
    await flush();
    expect(mocks.createShareLink.mock.calls[0][0].fileIds).toEqual([uploadedA.id]);
    expect(body()).toContain("1 file");
  });

  it("rejects custom dates outside 1 hour to 90 days and focuses the date", async () => {
    mocks.fetchOwnerShares.mockResolvedValue([]);
    await renderSheet();
    click(buttonByText("Custom…"));
    const date = input("share-expiry");
    click(buttonByText("Create link"));
    await flush();
    expect(body()).toContain("Choose a date.");
    expect(document.activeElement?.id).toBe("share-expiry");

    setValue(date, "01-06-2027");
    expect(body()).toContain("Choose a date between 1 hour and 90 days from now.");
    click(buttonByText("Create link"));
    await flush();
    expect(mocks.createShareLink).not.toHaveBeenCalled();
  });
});

describe("SharedView", () => {
  async function renderView() {
    await act(async () =>
      root.render(
        <QueryCacheProvider cache={createQueryCache()}>
          <SharedView />
        </QueryCacheProvider>
      )
    );
    await flush();
  }

  it("shows server status and views, and revokes through the server after confirmation", async () => {
    mocks.fetchOwnerShares.mockResolvedValue([serverShare()]);
    await renderView();

    expect(body()).toContain("1 active link");
    expect(container.querySelector("li")?.textContent).toContain("7 views");
    expect(container.querySelector("li")?.textContent).toContain("Expires in 3");

    click(document.body.querySelector('[aria-label="View share: Test Aadhaar"]')!);
    expect(body()).toContain("vault.example/s/TOKEN123");
    expect(body()).not.toContain("FRAGMENTKEY");
    click(buttonByText("AccessDownload button off"));
    expect(body()).toContain("Firefox on Linux");
    expect(body()).toContain("Not set");

    mocks.revokeShareLink.mockResolvedValue({ id: "s-1", revoked: true, contentRemoved: true });
    click(buttonByText("Revoke access"));
    click(buttonByText("Revoke link"));
    await flush();

    expect(mocks.revokeShareLink).toHaveBeenCalledWith("s-1");
    expect(mocks.toast.success).toHaveBeenCalledWith("Link revoked", expect.anything());
    expect(body()).toContain("0 active links");
    expect(mocks.fetchOwnerShares).toHaveBeenCalledTimes(1);
  });

  it("keeps the link active and explains when revoking fails", async () => {
    mocks.fetchOwnerShares.mockResolvedValue([serverShare()]);
    mocks.revokeShareLink.mockRejectedValue(new ShareRequestError("unavailable"));
    await renderView();

    click(document.body.querySelector('[aria-label="View share: Test Aadhaar"]')!);
    click(buttonByText("Revoke access"));
    click(buttonByText("Revoke link"));
    await flush();

    expect(document.body.querySelector('[role="alert"]')?.textContent).toMatch(/unavailable/i);
    expect(buttonByText("Try again")).toBeTruthy();
    expect(body()).toContain("1 active link");
  });

  it("marks documents edited after sharing and links them back to the vault", async () => {
    mocks.fetchOwnerShares.mockResolvedValue([serverShare()]);
    vault.reset({ shares: [localShare], documents: [{ ...doc, updatedAt: new Date(NOW - 60_000).toISOString() }] });
    await renderView();
    click(document.body.querySelector('[aria-label="View share: Test Aadhaar"]')!);
    expect(body()).toContain("Edited after sharing · recipient sees the earlier version");
    expect(body()).toContain("Nothing else in your vault is shared.");
    const link = [...document.body.querySelectorAll("a")].find((a) => a.textContent?.includes("Test Aadhaar"));
    expect(link?.getAttribute("href")).toBe("/documents?id=doc-test");
  });

  it("falls back to saved details with a retry when status can't load", async () => {
    mocks.fetchOwnerShares.mockRejectedValue(new ShareRequestError("unavailable"));
    await renderView();
    expect(body()).toContain("Showing what's saved in your vault.");
    mocks.fetchOwnerShares.mockResolvedValue([serverShare()]);
    click(buttonByText("Retry"));
    await flush();
    expect(body()).not.toContain("Showing what's saved in your vault.");
  });

  it("starts a new link from here by picking documents", async () => {
    mocks.fetchOwnerShares.mockResolvedValue([serverShare()]);
    await renderView();
    vi.useFakeTimers({ toFake: ["Date", "setTimeout"], now: NOW });
    click(buttonByText("Choose documents"));
    click(buttonByText("Continue"));
    expect(body()).toContain("Choose at least one document.");
    click(document.body.querySelector('[role="dialog"] input[type="checkbox"]')!);
    click(buttonByText("Continue"));
    await act(async () => {
      vi.advanceTimersByTime(250);
    });
    expect(body()).toContain("Share Test Aadhaar");
    expect(body()).toContain("1 active link for this document");
    expect(document.body.querySelector('a[href="/shared?id=s-1"]')).toBeTruthy();
    expect(buttonByText("Create link")).toBeTruthy();
  });
});

