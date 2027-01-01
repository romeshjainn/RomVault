import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ available: [] as string[], plugin: {} as Record<string, ReturnType<typeof vi.fn>>, registered: vi.fn() }));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isPluginAvailable: (name: string) => mocks.available.includes(name) },
  registerPlugin: (name: string) => {
    mocks.registered(name);
    return mocks.plugin;
  },
}));
vi.mock("@/lib/ota/native", () => ({ getNativeInfo: async () => ({ version: "1.0.4", build: 4, nativeApi: 2, builtAt: "" }) }));

const { checkNativeRelease, installNativeRelease, newerRelease } = await import("@/lib/native/app-updater");
const { clearWidgets, getWidgetStatus, syncWidgets } = await import("@/lib/widgets/native");

const source = { bankAccounts: [], creditCards: [], today: "2026-12-10" };

beforeEach(() => {
  mocks.available = [];
  mocks.plugin = {};
  mocks.registered.mockReset();
  vi.stubGlobal("window", { Capacitor: { isNativePlatform: () => true, getPlatform: () => "android" } });
});

afterEach(() => vi.unstubAllGlobals());

describe("newerRelease", () => {
  it("accepts only a higher version code", () => {
    const release = (versionCode: unknown) => ({ versionName: "1.0.5", versionCode });
    expect(newerRelease(release(5), 4)).toEqual({ versionName: "1.0.5", versionCode: 5 });
    expect(newerRelease(release(10), 9)?.versionCode).toBe(10);
    for (const code of [4, 3, "5", 5.5, Number.NaN, undefined]) expect(newerRelease(release(code), 4)).toBeNull();
    expect(newerRelease(null, 4)).toBeNull();
  });
});

describe("older installed apps", () => {
  it("do nothing without the new plugins", async () => {
    expect(await checkNativeRelease()).toBeNull();
    expect(await getWidgetStatus()).toBeNull();
    await syncWidgets(source);
    await clearWidgets();
    await expect(installNativeRelease({ versionName: "1.0.5", versionCode: 5 })).rejects.toMatchObject({ code: "unavailable" });
    expect(mocks.registered).not.toHaveBeenCalled();
  });
});

describe("with the plugins", () => {
  it("reports progress, stops listening and keeps the native reason", async () => {
    mocks.available = ["AppUpdater"];
    const remove = vi.fn(async () => undefined);
    let report = (data: { fraction: number }) => void data;
    mocks.plugin = {
      addListener: vi.fn(async (_event: string, listener: typeof report) => {
        report = listener;
        return { remove };
      }),
      install: vi.fn(async () => {
        report({ fraction: 0.5 });
        throw { code: "untrusted" };
      }),
    };
    const onProgress = vi.fn();
    await expect(installNativeRelease({ versionName: "1.0.5", versionCode: 5 }, onProgress)).rejects.toMatchObject({ code: "untrusted" });
    expect(onProgress).toHaveBeenCalledWith(0.5);
    expect(remove).toHaveBeenCalledOnce();
  });

  it("pushes nothing while widgets are off and clears the snapshot when the vault is empty", async () => {
    mocks.available = ["WidgetBridge"];
    const status = { enabled: false, showAmounts: false, selected: [] };
    mocks.plugin = { getStatus: vi.fn(async () => status), push: vi.fn(), clearSnapshot: vi.fn(), setOptions: vi.fn() };
    await syncWidgets(source);
    expect(mocks.plugin.clearSnapshot).not.toHaveBeenCalled();
    status.enabled = true;
    await syncWidgets(source);
    expect(mocks.plugin.clearSnapshot).toHaveBeenCalledOnce();
    expect(mocks.plugin.push).not.toHaveBeenCalled();
    await clearWidgets();
    expect(mocks.plugin.setOptions).toHaveBeenCalledWith({ enabled: false, showAmounts: false });
  });
});
