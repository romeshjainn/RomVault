// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SyncStatus as SyncStatusValue } from "@/lib/sync/types";
import { FakeCaches, FakeContainer, FakeRegistration, FakeWorker, installFakeContainer, removeFakeContainer } from "./fake-sw-container";

const toastMock = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastMock }));

const { SyncStatus, formatLastSync, syncIndicatorState } = await import("@/components/layout/sync-status");
const { PwaController, WARMED_KEY } = await import("@/components/offline/pwa-controller");
const { setOfflineEnabled } = await import("@/lib/sync/offline-flag");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

const base: SyncStatusValue = { state: "idle", pending: 0, failed: 0, offlineReady: false };

function setOnline(value: boolean) {
  Object.defineProperty(navigator, "onLine", { value, configurable: true });
  window.dispatchEvent(new Event(value ? "online" : "offline"));
}

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  setOnline(true);
  toastMock.mockClear();
  toastMock.dismiss.mockClear();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe("SyncStatus with an offline copy", () => {
  const label = (lastSyncAt?: string) => {
    act(() => root.render(<SyncStatus status={{ ...base, offlineReady: true, lastSyncAt }} onRetry={() => undefined} />));
    return host.querySelector("button")!.getAttribute("aria-label");
  };

  it("only says synced after a recent download", () => {
    expect(label(new Date().toISOString())).toContain("Sync status: Synced.");
    expect(label(new Date(Date.now() - 60 * 60_000).toISOString())).toContain("Sync status: Saved.");
    expect(label()).toContain("Sync status: Saved.");
  });
});

describe("syncIndicatorState", () => {
  it("maps engine status and connectivity to indicator states", () => {
    expect(syncIndicatorState(base, true)).toBe("synced");
    expect(syncIndicatorState({ ...base, pending: 2 }, true)).toBe("pending");
    expect(syncIndicatorState({ ...base, state: "syncing", pending: 2 }, true)).toBe("syncing");
    expect(syncIndicatorState({ ...base, failed: 1 }, true)).toBe("failed");
    expect(syncIndicatorState({ ...base, state: "error" }, true)).toBe("failed");
    expect(syncIndicatorState({ ...base, state: "offline" }, true)).toBe("offline");
    expect(syncIndicatorState({ ...base, state: "syncing" }, false)).toBe("offline");
  });

  it("formats the last sync time", () => {
    const now = Date.parse("2026-11-28T12:00:00Z");
    expect(formatLastSync(undefined, now)).toBe("Not synced on this device yet");
    expect(formatLastSync("garbage", now)).toBe("Not synced on this device yet");
    expect(formatLastSync("2026-11-28T11:59:50Z", now)).toBe("Last synced just now");
    expect(formatLastSync("2026-11-28T11:55:00Z", now)).toBe("Last synced 5 min ago");
    expect(formatLastSync("2026-11-28T09:00:00Z", now)).toBe("Last synced 3h ago");
    expect(formatLastSync("2026-11-27T12:00:00Z", now)).toBe("Last synced 1 day ago");
  });
});

describe("<SyncStatus />", () => {
  function render(status: SyncStatusValue, onRetry = vi.fn()) {
    act(() => root.render(<SyncStatus status={status} onRetry={onRetry} />));
    return { button: host.querySelector("button")!, onRetry };
  }

  it("stays visible once synced", () => {
    const { button } = render({ ...base, lastSyncAt: new Date().toISOString() });
    expect(button?.getAttribute("data-state-sync")).toBe("synced");
  });

  it("syncs on click while changes are pending", () => {
    const { button, onRetry } = render({ ...base, pending: 1, lastSyncAt: new Date().toISOString() });
    expect(button.getAttribute("aria-label")).toBe("Sync status: 1 pending. Last synced just now. Select to sync now.");
    act(() => button.click());
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("shows pending count", () => {
    const { button } = render({ ...base, pending: 3 });
    expect(button.textContent).toContain("3 pending");
    expect(button.getAttribute("data-state-sync")).toBe("pending");
  });

  it("is busy while syncing and ignores clicks", () => {
    const { button, onRetry } = render({ ...base, state: "syncing" });
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(button.querySelector("svg")!.getAttribute("class")).toContain("motion-safe:animate-spin");
    act(() => button.click());
    expect(onRetry).not.toHaveBeenCalled();
  });

  it("offers retry when failed and announces it", () => {
    const { button, onRetry } = render({ ...base, state: "error", failed: 2, error: "Some changes couldn't be saved." });
    expect(button.getAttribute("aria-label")).toContain("Sync failed");
    expect(button.getAttribute("aria-label")).toContain("Select to retry.");
    expect(button.className).toContain("text-destructive");
    expect(host.querySelector('[role="status"]')!.textContent).toBe("Sync failed");
    act(() => button.click());
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("switches to offline when the browser goes offline and explains instead of syncing", () => {
    const { button, onRetry } = render({ ...base, pending: 2 });
    act(() => setOnline(false));
    expect(button.textContent).toContain("Offline · 2 pending");
    expect(button.getAttribute("aria-disabled")).toBe("true");
    act(() => button.click());
    expect(onRetry).not.toHaveBeenCalled();
    expect(toastMock).toHaveBeenCalledWith("You're offline", expect.any(Object));
    act(() => setOnline(true));
    expect(button.textContent).toContain("2 pending");
  });
});

describe("<PwaController />", () => {
  let container: FakeContainer;
  let fakeCaches: FakeCaches;

  beforeEach(() => {
    container = installFakeContainer();
    fakeCaches = new FakeCaches();
    vi.stubGlobal("caches", fakeCaches);
  });

  afterEach(() => {
    removeFakeContainer();
    vi.unstubAllGlobals();
  });

  const flush = async () => {
    for (let index = 0; index < 10; index += 1) await act(async () => undefined);
  };

  it("registers without saving pages while offline mode is off", async () => {
    fakeCaches.names = new Set(["vault-shell-v1", "vault-static-v1"]);
    act(() => root.render(<PwaController enabledInDevelopment warmUrls={["/"]} />));
    await flush();
    expect(container.registerCalls).toHaveLength(1);
    expect(container.nextRegistration.active!.messages).toEqual([]);
    expect([...fakeCaches.names]).toEqual(["vault-static-v1"]);
  });

  it("leaves warming to the signed-in app on the login screen", async () => {
    setOfflineEnabled(true);
    act(() => root.render(<PwaController enabledInDevelopment warm={false} warmUrls={["/"]} />));
    await flush();
    expect(container.nextRegistration.active!.messages).toEqual([]);
    act(() => root.unmount());
    root = createRoot(host);
    act(() => root.render(<PwaController enabledInDevelopment warmUrls={["/"]} />));
    await flush();
    expect(container.nextRegistration.active!.messages).toEqual([{ type: "WARM_URLS", urls: ["/"] }]);
  });

  it("registers, warms once per build and offers updates when enabled", async () => {
    setOfflineEnabled(true);
    container.controller = new FakeWorker("https://vault.example/sw.js");
    container.nextRegistration.active = Object.assign(new FakeWorker("https://vault.example/sw.js"), { warmReply: { saved: 2, failed: 0 } });
    act(() => root.render(<PwaController enabledInDevelopment warmUrls={["/", "/documents"]} />));
    await flush();
    expect(container.registerCalls).toHaveLength(1);
    const registration = container.nextRegistration;
    expect(registration.active!.messages).toEqual([{ type: "WARM_URLS", urls: ["/", "/documents"] }]);

    const next = new FakeWorker("https://vault.example/sw.js", "installing");
    registration.installing = next;
    registration.dispatchEvent(new Event("updatefound"));
    next.setState("installed");
    expect(toastMock).toHaveBeenCalledWith("Update available", expect.objectContaining({ id: "vault-app-update" }));
    const options = toastMock.mock.calls.at(-1)![1] as { action: { onClick: () => void } };
    options.action.onClick();
    expect(next.messages).toEqual([{ type: "SKIP_WAITING" }]);

    act(() => root.unmount());
    root = createRoot(host);
    act(() => root.render(<PwaController enabledInDevelopment warmUrls={["/", "/documents"]} />));
    await flush();
    expect(registration.active!.messages).toHaveLength(1);
    window.sessionStorage.clear();
    act(() => root.unmount());
    root = createRoot(host);
    act(() => root.render(<PwaController enabledInDevelopment warmUrls={["/", "/documents"]} />));
    await flush();
    expect(registration.active!.messages).toHaveLength(1);
  });

  it("warms again after a new build or after offline mode is turned back on", async () => {
    window.localStorage.setItem(WARMED_KEY, "previous-build");
    setOfflineEnabled(true);
    act(() => root.render(<PwaController enabledInDevelopment warmUrls={["/"]} />));
    await flush();
    const registration = container.nextRegistration;
    expect(registration.active!.messages).toEqual([{ type: "WARM_URLS", urls: ["/"] }]);
    act(() => setOfflineEnabled(false));
    await flush();
    act(() => setOfflineEnabled(true));
    await flush();
    expect(registration.active!.messages).toHaveLength(2);
  });

  it("keeps retrying a partial warm on reconnect and on the next launch", async () => {
    setOfflineEnabled(true);
    const worker = Object.assign(new FakeWorker("https://vault.example/sw.js"), { warmReply: { saved: 1, failed: 1 } });
    container.nextRegistration.active = worker;
    act(() => root.render(<PwaController enabledInDevelopment warmUrls={["/", "/documents"]} />));
    await flush();
    expect(worker.messages).toHaveLength(1);
    expect(window.localStorage.getItem(WARMED_KEY)).toBeNull();

    act(() => setOnline(true));
    await flush();
    expect(worker.messages).toHaveLength(2);

    act(() => root.unmount());
    root = createRoot(host);
    worker.warmReply = { saved: 2, failed: 0 };
    act(() => root.render(<PwaController enabledInDevelopment warmUrls={["/", "/documents"]} />));
    await flush();
    expect(worker.messages).toHaveLength(3);
    expect(window.localStorage.getItem(WARMED_KEY)).not.toBeNull();

    act(() => setOnline(true));
    await flush();
    expect(worker.messages).toHaveLength(3);
  });

  it("waits for a connection before warming", async () => {
    setOfflineEnabled(true);
    const worker = Object.assign(new FakeWorker("https://vault.example/sw.js"), { warmReply: { saved: 1, failed: 0 } });
    container.nextRegistration.active = worker;
    setOnline(false);
    act(() => root.render(<PwaController enabledInDevelopment warmUrls={["/"]} />));
    await flush();
    expect(worker.messages).toEqual([]);
    act(() => setOnline(true));
    await flush();
    expect(worker.messages).toEqual([{ type: "WARM_URLS", urls: ["/"] }]);
    expect(window.localStorage.getItem(WARMED_KEY)).not.toBeNull();
  });

  it("keeps the worker and deletes page shells when offline mode is turned off", async () => {
    setOfflineEnabled(true);
    act(() => root.render(<PwaController enabledInDevelopment />));
    await flush();
    fakeCaches.names = new Set(["vault-shell-v1", "vault-static-v1"]);
    act(() => setOfflineEnabled(false));
    await flush();
    expect(container.nextRegistration.unregistered).toBe(false);
    expect([...fakeCaches.names]).toEqual(["vault-static-v1"]);
  });

  it("does not register outside production unless allowed", async () => {
    setOfflineEnabled(true);
    act(() => root.render(<PwaController />));
    await flush();
    expect(container.registerCalls).toHaveLength(0);
  });

  it("cleans up a production worker left on a development origin", async () => {
    const stale = new FakeRegistration();
    stale.active = new FakeWorker("https://vault.example/sw.js");
    container.registrations.push(stale);
    fakeCaches.names.add("vault-static-v1");
    act(() => root.render(<PwaController />));
    await flush();
    expect(stale.unregistered).toBe(true);
    expect(fakeCaches.names.size).toBe(0);
  });
});
