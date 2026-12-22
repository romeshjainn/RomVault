// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ updates: null as { isNative: boolean } | null }));

vi.mock("@/lib/ota/use-updates", () => ({ useUpdates: () => mocks.updates }));

const { AndroidAppSettings, LATEST_APK_URL } = await import("@/components/settings/android-app-settings");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
});

describe("<AndroidAppSettings />", () => {
  it("links to the latest release in a browser without claiming a version", () => {
    mocks.updates = { isNative: false };
    act(() => root.render(<AndroidAppSettings />));
    expect(container.querySelector("a")?.getAttribute("href")).toBe(LATEST_APK_URL);
    expect(container.textContent).not.toMatch(/Up to date|\d+\.\d+\.\d+/);
  });

  it.each([null, { isNative: true }])("shows nothing in the Android app or before it is known", (updates) => {
    mocks.updates = updates;
    act(() => root.render(<AndroidAppSettings />));
    expect(container.innerHTML).toBe("");
  });
});
