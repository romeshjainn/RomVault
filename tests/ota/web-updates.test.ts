// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({
  snapshot: { isNative: false, status: "unknown", latest: null as { id: string } | null },
  listeners: new Set<() => void>(),
  check: vi.fn(),
}));

vi.mock("@/lib/ota/updater", () => ({
  checkForUpdate: env.check,
  getUpdateSnapshot: () => env.snapshot,
  subscribeUpdates: (listener: () => void) => {
    env.listeners.add(listener);
    return () => env.listeners.delete(listener);
  },
}));

const { watchWebUpdates } = await import("@/lib/ota/web-updates");
const publish = (id: string) => {
  env.snapshot = { isNative: false, status: "available", latest: { id } };
  for (const listener of env.listeners) listener();
};

let stop = () => undefined as void;

beforeEach(() => {
  env.check.mockReset().mockResolvedValue(undefined);
  env.snapshot = { isNative: false, status: "unknown", latest: null };
});
afterEach(() => stop());

describe("watchWebUpdates", () => {
  it("checks at start, on return and on reconnect, and tells once per build", () => {
    const onAvailable = vi.fn();
    stop = watchWebUpdates(onAvailable);
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("online"));
    expect(env.check).toHaveBeenCalledTimes(3);
    publish("b");
    publish("b");
    expect(onAvailable).toHaveBeenCalledTimes(1);
    publish("c");
    expect(onAvailable).toHaveBeenCalledTimes(2);
    stop();
    publish("d");
    expect(onAvailable).toHaveBeenCalledTimes(2);
  });

  it("stays quiet in the Android app", () => {
    env.snapshot = { isNative: true, status: "available", latest: { id: "b" } };
    const onAvailable = vi.fn();
    stop = watchWebUpdates(onAvailable);
    expect(env.check).not.toHaveBeenCalled();
    expect(onAvailable).not.toHaveBeenCalled();
  });
});
