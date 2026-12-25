// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { vaultState } from "../dashboard/fixtures";

const mocks = vi.hoisted(() => ({ state: {} as unknown }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined }), usePathname: () => "/" }));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light", setTheme: () => undefined }) }));
vi.mock("@/lib/vault-store", () => ({ useVault: () => mocks.state, useItemMeta: () => ({}) }));
vi.mock("@/lib/vault/session-provider", () => ({ useVaultSession: () => ({ lock: () => undefined }) }));

const { CommandSearch } = await import("@/components/layout/command-search");
const { SearchField } = await import("@/components/common/search-field");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  mocks.state = vaultState();
  window.matchMedia = (() => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
  window.HTMLElement.prototype.scrollIntoView ??= () => undefined;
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
});

const slash = () => act(async () => void document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true, cancelable: true })));

it("opens the vault search with / when the screen has no search", async () => {
  await act(async () => root.render(<CommandSearch />));
  await slash();
  expect(document.querySelector('[role="dialog"] input')).not.toBeNull();
});

it("leaves / to the screen's own search", async () => {
  await act(async () =>
    root.render(
      <>
        <CommandSearch />
        <SearchField shortcut value="" onValueChange={() => undefined} aria-label="Search notes" />
      </>
    )
  );
  await slash();
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Search notes");
});

it("shows the essentials sheet and masks numbers until they are revealed", async () => {
  mocks.state = vaultState({}, { vehicles: [{ id: "v1", nickname: "City car", registrationNumber: "KA01AB1234", insurance: { provider: "Acko", policyNumber: "POL123456" } }] } as never);
  await act(async () => root.render(<CommandSearch />));
  await slash();
  const action = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((option) => option.textContent?.includes("Essentials sheet"))!;
  await act(async () => action.click());

  const page = document.querySelector("[data-essentials-print]")!;
  expect(page.textContent).toContain("KA01AB1234");
  expect(page.textContent).toContain("•••••3456");
  await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Show full number for City car, Acko"]')!.click());
  expect(page.textContent).toContain("POL123456");

  const row = [...document.querySelectorAll<HTMLElement>('[role="checkbox"]')].find((box) => box.textContent?.includes("KA01AB1234"))!;
  await act(async () => row.click());
  expect(page.textContent).not.toContain("KA01AB1234");
});
