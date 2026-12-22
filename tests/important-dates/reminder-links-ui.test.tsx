// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { generateVaultKey } from "@/lib/crypto/keys";
import type { Reminder } from "@/lib/types";
import { createFakeEngine, createFakeServices, encryptedRow, USER_ID } from "../store/fake-engine";
import { creditCard, doc, note } from "../relations/fixtures";

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));
const replace = vi.hoisted(() => vi.fn());

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), toastMock) }));
vi.mock("next/navigation", () => {
  const router = { push: () => undefined, replace, refresh: () => undefined, prefetch: () => undefined };
  return { usePathname: () => "/notes/dates", useRouter: () => router, useSearchParams: () => new URLSearchParams() };
});
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/vault/session-provider", () => ({
  useVaultSession: () => ({ status: "unlocked", userId: USER_ID, getVaultKey: () => null, lock: () => undefined, onLock: () => () => undefined }),
}));

const { VaultStoreProvider, useVault } = await import("@/lib/vault-store");
const { ImportantDatesView } = await import("@/components/important-dates/important-dates-view");

let root: Root;
let host: HTMLDivElement;
let vault: ReturnType<typeof useVault>;

function Probe() {
  const current = useVault();
  vi.stubGlobal("vaultProbe", current);
  return null;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  Object.values(toastMock).forEach((mock) => mock.mockReset());
  replace.mockReset();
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
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const reminder: Reminder = {
  id: "r1",
  title: "Rent",
  date: "2020-01-10",
  files: [],
  urls: [],
  notify: false,
  bill: { amount: 1200 },
  repeat: { every: "monthly", day: 10 },
  createdAt: "2020-01-01T00:00:00.000Z",
  updatedAt: "2020-01-01T00:00:00.000Z",
};

const state = () => (vault = (globalThis as unknown as { vaultProbe: ReturnType<typeof useVault> }).vaultProbe);
const saved = () => state().reminders.find((entry) => entry.id === "r1")!;
const button = (text: string, scope: ParentNode = document) => [...scope.querySelectorAll("button")].find((entry) => entry.textContent?.trim() === text)!;
const click = (element: Element) => act(async () => (element as HTMLElement).click());
const undoLast = () => act(async () => toastMock.success.mock.lastCall![1].action.onClick());

async function mount(initialId?: string) {
  const key = await generateVaultKey();
  const local = createFakeEngine([
    await encryptedRow(key, "reminders", reminder),
    await encryptedRow(key, "notes", note("n1", { title: "Landlord chat" })),
    await encryptedRow(key, "documents", doc("d1", { title: "Lease" })),
    await encryptedRow(key, "creditCards", creditCard("cc1", undefined, { statements: [{ id: "s1", statementDate: "2020-01-05", dueDate: "2020-01-25", amount: 900 }] })),
  ]);
  const deps = { userId: USER_ID, getVaultKey: () => key, createEngine: () => local, createServices: () => createFakeServices() };
  await act(async () =>
    root.render(
      <VaultStoreProvider deps={deps}>
        <Probe />
        <ImportantDatesView initialId={initialId} />
      </VaultStoreProvider>
    )
  );
  await act(async () => vi.waitFor(() => expect(state().reminders).toHaveLength(1)));
}

it("links items from the reminder only, and survives unlink undo and deleting the linked item", async () => {
  await mount("r1");
  await click(button("Link item"));
  const option = [...document.querySelectorAll('[role="checkbox"]')].find((entry) => entry.textContent?.includes("Landlord chat"))!;
  await click(option);
  await click(button("Link 1 item"));
  expect(saved().links).toEqual([{ collection: "notes", id: "n1" }]);
  expect(state().notes[0]).not.toHaveProperty("links");

  const row = () => document.querySelector('a[href="/notes?id=n1"]');
  expect(row()).not.toBeNull();
  await click(document.querySelector('[aria-label="Unlink Landlord chat"]')!);
  expect(saved()).not.toHaveProperty("links");
  await undoLast();
  await act(async () => vi.waitFor(() => expect(saved().links).toEqual([{ collection: "notes", id: "n1" }])));

  let restore = () => undefined as void;
  await act(async () => {
    restore = vault.actions.remove("notes", "n1");
  });
  expect(row()).toBeNull();
  await act(async () => restore());
  expect(row()).not.toBeNull();
});

it("leaves the address alone when a related item is opened", async () => {
  await mount("r1");
  await act(async () => vault.actions.save("reminders", { ...reminder, links: [{ collection: "notes", id: "n1" }] }));
  replace.mockReset();
  const row = document.querySelector('a[href="/notes?id=n1"]')!;
  row.addEventListener("click", (event) => event.preventDefault());
  await click(row);
  expect(replace).not.toHaveBeenCalled();
});

it("shows a payment after Mark paid and removes it with Undo", async () => {
  await mount("r1");
  await click(button("Mark paid"));
  expect(saved().date).toBe("2020-02-10");
  expect(saved().history).toMatchObject([{ dueOn: "2020-01-10", amount: 1200 }]);
  await undoLast();
  await act(async () => vi.waitFor(() => expect(saved().date).toBe("2020-01-10")));
  expect(saved()).not.toHaveProperty("history");
});

it("lists an overdue card bill inside Overdue with its own Mark paid", async () => {
  await mount();
  const overdue = document.querySelector('section[aria-labelledby="reminders-overdue"]')!;
  expect(overdue.querySelector('a[href="/credit-cards?id=cc1"]')).not.toBeNull();
  expect(overdue.textContent).toContain("Rent");
  await click(overdue.querySelector('[aria-label="Mark Rewards as paid"]')!);
  expect(state().creditCards[0].statements![0].paidOn).toBeTruthy();
});
