// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ native: true, available: ["FileSaver", "App"], launch: undefined as string | undefined }));
const save = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());
const app = vi.hoisted(() => ({ addListener: vi.fn(), remove: vi.fn() }));

vi.mock("@/lib/sms/native", () => ({ isNativeAndroid: () => env.native }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));
vi.mock("@capacitor/core", () => ({
  Capacitor: { isPluginAvailable: (name: string) => env.available.includes(name) },
  registerPlugin: () => ({ save }),
}));
vi.mock("@capacitor/app", () => ({
  App: { getLaunchUrl: async () => (env.launch ? { url: env.launch } : undefined), addListener: app.addListener },
}));

const { saveObjectUrl } = await import("@/components/files/save-file");
const { listenForWidgetTaps, widgetPath } = await import("@/lib/native/widget-links");

let clicks: string[];

beforeEach(() => {
  env.native = true;
  env.available = ["FileSaver", "App"];
  env.launch = undefined;
  clicks = [];
  save.mockReset().mockResolvedValue(undefined);
  toastError.mockReset();
  app.addListener.mockReset().mockResolvedValue({ remove: app.remove });
  sessionStorage.clear();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    clicks.push(this.download);
  });
  vi.stubGlobal("fetch", async () => ({ blob: async () => new Blob(["hello"], { type: "text/plain" }) }));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("saveObjectUrl", () => {
  it("sends the file to the Android app", async () => {
    expect(await saveObjectUrl("blob:x", "note.txt")).toBe(true);
    expect(save).toHaveBeenCalledWith({ name: "note.txt", mimeType: "text/plain", data: btoa("hello") });
    expect(clicks).toEqual([]);
  });

  it("keeps the link download in a browser and in an older app", async () => {
    env.available = [];
    expect(await saveObjectUrl("blob:x", "old.txt")).toBe(true);
    env.native = false;
    const pending = saveObjectUrl("blob:x", "web.txt");
    expect(clicks).toEqual(["old.txt", "web.txt"]);
    expect(await pending).toBe(true);
    expect(save).not.toHaveBeenCalled();
  });

  it("reports a failed save instead of throwing", async () => {
    save.mockRejectedValue({ code: "unsupported" });
    expect(await saveObjectUrl("blob:x", "note.txt")).toBe(false);
    expect(toastError).toHaveBeenCalledWith("Couldn't save note.txt", { description: "Saving files needs Android 10 or newer." });
  });
});

describe("widget taps", () => {
  it("accepts only the two item pages", () => {
    expect(widgetPath("vault://widget/credit-cards?id=a%26b")).toBe("/credit-cards?id=a%26b");
    expect(widgetPath("vault://widget/bank-accounts?id=1")).toBe("/bank-accounts?id=1");
    for (const url of ["vault://widget/settings?id=1", "vault://widget/credit-cards", "https://widget/credit-cards?id=1", "vault://other/credit-cards?id=1", "nope", null])
      expect(widgetPath(url)).toBeNull();
  });

  it("opens the launch item once per session and later taps every time", async () => {
    env.launch = "vault://widget/credit-cards?id=1";
    const navigate = vi.fn();
    await listenForWidgetTaps(navigate);
    const stop = await listenForWidgetTaps(navigate);
    expect(navigate.mock.calls).toEqual([["/credit-cards?id=1"]]);
    app.addListener.mock.calls[0][1]({ url: "vault://widget/bank-accounts?id=2" });
    expect(navigate).toHaveBeenLastCalledWith("/bank-accounts?id=2");
    stop();
    expect(app.remove).toHaveBeenCalled();
  });
});
