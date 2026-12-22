// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  signOut: vi.fn(async () => undefined),
  wipe: vi.fn(async () => undefined),
  lockAndWipe: vi.fn(async () => undefined),
  stop: vi.fn(async () => undefined),
}));

vi.mock("@/components/auth/use-sign-out", () => ({ useSignOut: () => mocks.signOut }));
vi.mock("@/components/account/wipe-device-data", () => ({ wipeDeviceData: mocks.wipe }));
vi.mock("@/lib/vault/session-provider", () => ({ useVaultSession: () => ({ userId: "user", lockAndWipe: mocks.lockAndWipe }) }));

const { SignOutButton } = await import("@/components/auth/sign-out-button");

let host: HTMLDivElement;
let root: Root;

const button = (label: string) => [...document.querySelectorAll("button")].find((el) => el.textContent?.trim() === label)!;
const online = (value: boolean) => Object.defineProperty(navigator, "onLine", { value, configurable: true });

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks();
  document.cookie = "sb-ref-auth-token.0=secret; Path=/";
  document.cookie = "theme=dark; Path=/";
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(<SignOutButton engine={{ stop: mocks.stop }} />));
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  online(true);
});

it("signs out normally online", async () => {
  online(true);
  await act(async () => button("Sign out").click());
  expect(mocks.signOut).toHaveBeenCalledTimes(1);
  expect(mocks.wipe).not.toHaveBeenCalled();
});

it("offline, warns about unsynced changes and wipes only after confirmation", async () => {
  online(false);
  await act(async () => button("Sign out").click());
  expect(document.body.textContent).toContain("haven't synced yet are lost for good");
  await act(async () => button("Cancel").click());
  expect(mocks.wipe).not.toHaveBeenCalled();
  expect(document.cookie).toContain("sb-ref-auth-token");

  await act(async () => button("Sign out").click());
  await act(async () => button("Remove from this device").click());
  expect(mocks.stop).toHaveBeenCalled();
  expect(mocks.lockAndWipe).toHaveBeenCalled();
  expect(mocks.wipe).toHaveBeenCalledWith({ userId: "user", engine: null });
  expect(document.cookie).toBe("theme=dark");
  expect(mocks.signOut).not.toHaveBeenCalled();
});
