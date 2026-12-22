// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateVaultKey } from "@/lib/crypto/keys";
import type { VaultDocument, Vehicle } from "@/lib/types";
import { createFakeEngine, createFakeServices, encryptedRow, USER_ID } from "../store/fake-engine";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/vehicle",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/vault/session-provider", () => ({
  useVaultSession: () => ({ status: "unlocked", userId: USER_ID, getVaultKey: () => null, lock: () => undefined, onLock: () => () => undefined }),
}));
vi.mock("@/lib/sharing/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sharing/client")>()),
  fetchOwnerShares: async () => [],
}));

const { VaultStoreProvider, useVault } = await import("@/lib/vault-store");
const { VehicleLinkedPapers } = await import("@/components/vehicles/vehicle-linked-papers");
const { VehicleForm } = await import("@/components/vehicles/vehicle-form");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const licence: VaultDocument = {
  id: "d-dl",
  type: "driving-license",
  title: "My licence",
  holder: "Asha Rao",
  number: "MH0420110012345",
  issuer: "",
  values: {},
  customFields: [],
  files: [],
  updatedAt: "2026-11-01T10:00:00.000Z",
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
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

function Papers() {
  const { documents } = useVault();
  return (
    <>
      <p data-testid="titles">{documents.map((doc) => doc.title).join()}</p>
      <VehicleLinkedPapers vehicle={{ id: "v1", links: [] } as unknown as Vehicle} />
    </>
  );
}

async function render(children: React.ReactNode) {
  const key = await generateVaultKey();
  const engine = createFakeEngine([await encryptedRow(key, "documents", licence)]);
  const deps = { userId: USER_ID, getVaultKey: () => key, createEngine: () => engine, createServices: () => createFakeServices() };
  await act(async () => root.render(<VaultStoreProvider deps={deps}>{children}</VaultStoreProvider>));
  await waitFor(() => engine.syncCalls === 1);
}

async function waitFor(check: () => unknown) {
  const started = Date.now();
  while (!check()) {
    if (Date.now() - started > 3000) throw new Error("Timed out waiting for condition");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  }
}

const dialog = (text: string) => [...document.querySelectorAll<HTMLElement>('[role="dialog"][data-state="open"]')].find((el) => el.textContent?.includes(text));

async function clickButton(scope: ParentNode, text: string) {
  const button = [...scope.querySelectorAll("button")].find((el) => el.textContent?.trim() === text);
  if (!button) throw new Error(`No button ${text}`);
  await act(async () => button.click());
}

async function openLicence() {
  await render(<Papers />);
  await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Open My licence"]')!.click());
  await waitFor(() => dialog("My licence"));
}

describe("papers opened from a vehicle", () => {
  it("edits the document in place", async () => {
    await openLicence();
    await clickButton(dialog("My licence")!, "Edit");
    await waitFor(() => dialog("Edit My licence"));
    const title = document.querySelector<HTMLInputElement>("#vehicle-paper-form-title")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(title, "New licence");
      title.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await clickButton(document, "Save changes");
    await waitFor(() => dialog("New licence"));
    expect(document.querySelector("[data-testid=titles]")?.textContent).toBe("New licence");
  });

  it("opens the share sheet for the document", async () => {
    await openLicence();
    await clickButton(dialog("My licence")!, "Share");
    await waitFor(() => dialog("Share My licence"));
    expect(dialog("Share My licence")!.textContent).toContain("Create link");
  });
});

describe("VehicleForm focus", () => {
  it.each([
    ["insurance", "f-insuranceValidTill"],
    ["service", "f-nextServiceOn"],
  ] as const)("starts on the %s date when opened from its renewal tile", async (focus, id) => {
    await render(<VehicleForm id="f" focus={focus} onSave={() => undefined} />);
    expect(document.activeElement?.id).toBe(id);
  });
});
