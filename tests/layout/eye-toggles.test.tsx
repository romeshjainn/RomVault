// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetPrivacyMask } from "@/lib/privacy-mask";
import { resetShownAmounts } from "@/lib/show-amounts";
import { AmountsToggle } from "@/components/money/amounts-toggle";
import { PrivacyToggle } from "@/components/layout/privacy-toggle";
import { SecretInput } from "@/components/common/secret-input";

const vault = vi.hoisted(() => ({ masked: false, setPreference: vi.fn() }));
vi.mock("@/lib/vault-store", () => ({
  useVault: () => ({ preferences: { maskByDefault: vault.masked }, actions: { setPreference: vault.setPreference } }),
}));
vi.mock("sonner", () => ({ toast: vi.fn() }));

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  vault.masked = false;
  resetShownAmounts();
  resetPrivacyMask();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const button = () => host.querySelector("button")!;
const icon = () => button().querySelector("svg")!.getAttribute("class") ?? "";

describe("eye toggles share one convention", () => {
  it("AmountsToggle shows the current state and names the action", () => {
    act(() => root.render(<AmountsToggle />));
    expect(button().getAttribute("aria-label")).toBe("Hide amounts");
    expect(button().getAttribute("aria-pressed")).toBe("false");
    expect(icon()).toMatch(/lucide-eye(?!-off)/);

    act(() => button().click());
    expect(button().getAttribute("aria-label")).toBe("Show amounts");
    expect(button().getAttribute("aria-pressed")).toBe("true");
    expect(icon()).toContain("lucide-eye-off");
  });

  it("SecretInput shows the current state and names the action", () => {
    act(() => root.render(<SecretInput id="secret" label="Password" defaultValue="x" />));
    expect(button().getAttribute("aria-label")).toBe("Show password");
    expect(icon()).toContain("lucide-eye-off");

    act(() => button().click());
    expect(button().getAttribute("aria-label")).toBe("Hide password");
    expect(icon()).toMatch(/lucide-eye(?!-off)/);
  });

  it("PrivacyToggle shows the current state and names the action", () => {
    act(() => root.render(<PrivacyToggle />));
    expect(button().getAttribute("aria-label")).toBe("Hide sensitive values");
    expect(button().getAttribute("aria-pressed")).toBe("false");
    expect(button().hasAttribute("title")).toBe(false);
    expect(icon()).toMatch(/lucide-eye(?!-off)/);

    act(() => button().click());
    expect(vault.setPreference).not.toHaveBeenCalled();
    expect(button().getAttribute("aria-label")).toBe("Show sensitive values");
    expect(button().getAttribute("aria-pressed")).toBe("true");
    expect(icon()).toContain("lucide-eye-off");
  });
});
