// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateVaultKey } from "@/lib/crypto/keys";
import { resetShownAmounts } from "@/lib/show-amounts";
import type { BankAccount, CreditCard } from "@/lib/types";
import { account } from "../relations/fixtures";
import { createFakeEngine, createFakeServices, encryptedRow, USER_ID, type FakeEngine } from "../store/fake-engine";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined, prefetch: () => undefined }),
  usePathname: () => "/",
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/vault/session-provider", () => ({
  useVaultSession: () => ({ status: "unlocked", userId: USER_ID, getVaultKey: () => null, lock: () => undefined, onLock: () => () => undefined }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), dismiss: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), toast) }));

const { VaultStoreProvider, useVault } = await import("@/lib/vault-store");
const { MoneyOverviewView } = await import("@/components/money/money-overview-view");
const { debtProgress, investmentGain, monthlyBankFlow } = await import("@/lib/money");
const { confirmBalance } = await import("@/lib/balances");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const probe: { vault?: ReturnType<typeof useVault> } = {};
const vault = () => probe.vault!;

let container: HTMLDivElement;
let root: Root;
let engine: FakeEngine;

beforeEach(() => {
  toast.success.mockClear();
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  window.HTMLElement.prototype.scrollIntoView ??= () => undefined;
  window.HTMLElement.prototype.hasPointerCapture ??= () => false;
  window.HTMLElement.prototype.scrollTo = () => undefined;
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
  resetShownAmounts();
});

function Probe({ onVault }: { onVault: (value: ReturnType<typeof useVault>) => void }) {
  onVault(useVault());
  return null;
}

async function render(view: React.ReactNode, accounts: BankAccount[] = [], cards: CreditCard[] = []) {
  const key = await generateVaultKey();
  engine = createFakeEngine([
    await encryptedRow(key, "preferences", { maskByDefault: false }, { id: "preferences" }),
    ...(await Promise.all(accounts.map((item) => encryptedRow(key, "bankAccounts", item as unknown as Record<string, unknown>)))),
    ...(await Promise.all(cards.map((item) => encryptedRow(key, "creditCards", item as unknown as Record<string, unknown>)))),
  ]);
  const deps = { userId: USER_ID, getVaultKey: () => key, createEngine: () => engine, createServices: () => createFakeServices() };
  await act(async () => {
    root.render(
      <VaultStoreProvider deps={deps}>
        <Probe onVault={(value) => void (probe.vault = value)} />
        {view}
      </VaultStoreProvider>
    );
  });
  await act(async () => {
    await vi.waitFor(() => {
      expect(vault().bankAccounts).toHaveLength(accounts.length);
      expect(vault().creditCards).toHaveLength(cards.length);
      expect(vault().preferences.maskByDefault).toBe(false);
    });
  });
}

describe("money overview", () => {
  it("shows a first-run state instead of empty sections", async () => {
    await render(<MoneyOverviewView />);
    expect(container.textContent).toContain("Add your money");
    expect(container.textContent).not.toContain("Your money");
  });

  it("shows the total from the stored accounts", async () => {
    await render(<MoneyOverviewView />, [account("a1", { balance: 1234 })]);
    expect(container.querySelector('section[aria-label="Total money"]')?.textContent).toContain("₹1,234");
  });

  it("keeps lists closed until tapped and transactions on their own tab", async () => {
    await render(<MoneyOverviewView />, [account("a1", { balance: 1234 })]);
    const hidden = (selector: string) => container.querySelector<HTMLElement>(selector)!.hidden;
    expect(hidden("#bank-panel")).toBe(true);
    expect(hidden("#money-breakdown")).toBe(true);
    expect(hidden('[data-money-tab="transactions"]')).toBe(true);

    await act(async () => container.querySelector<HTMLElement>("#bank-heading button")!.click());
    expect(hidden("#bank-panel")).toBe(false);
    await act(async () => container.querySelector<HTMLElement>('[aria-controls="money-breakdown"]')!.click());
    expect(hidden("#money-breakdown")).toBe(false);

    await act(async () => [...container.querySelectorAll<HTMLElement>("button")].find((el) => el.textContent === "Transactions")!.click());
    expect(hidden('[data-money-tab="transactions"]')).toBe(false);
    expect(hidden('[data-money-tab="accounts"]')).toBe(true);
  });

  it("opens the section a link points to", async () => {
    window.HTMLElement.prototype.scrollIntoView ??= () => undefined;
    window.location.hash = "#money-owed";
    await render(<MoneyOverviewView />, [account("a1", { balance: 1234 })]);
    await act(async () => {
      await vi.waitFor(() => expect(container.querySelector<HTMLElement>("#money-owed-panel")!.hidden).toBe(false));
    });
    expect(container.querySelector<HTMLElement>("#bank-panel")!.hidden).toBe(true);
    expect(window.location.hash).toBe("");
  });
});

describe("money selectors", () => {
  it("derives debt progress, investment gain and monthly bank flow from stored records", () => {
    const debt = { id: "d1", direction: "i-owe" as const, counterparty: "Ravi", amount: 4000, createdAt: "", updatedAt: "" };
    const base = { source: "manual" as const, title: "A", at: "2026-12-05T10:00:00.000Z", device: "web" as const, target: { collection: "bankAccounts" as const, id: "b1" } };
    const repay = { ...base, id: "t1", kind: "repay" as const, direction: "debit" as const, amount: 6000, links: { debtId: "d1" } };
    const transfer = { ...base, id: "t2", kind: "transfer" as const, mode: "move" as const, direction: "debit" as const, amount: 500 };
    expect(debtProgress(debt, [repay])).toEqual({ paid: 6000, total: 10000 });
    expect(debtProgress(debt, [])).toBeUndefined();
    expect(investmentGain({ amount: 110, invested: 100 })).toEqual({ gain: 10, percent: 10 });
    expect(monthlyBankFlow([repay, transfer], "2026-12-22").at(-1)).toEqual({ month: "2026-12", moneyIn: 0, moneyOut: 6000, net: -6000 });
  });

  it("confirms a balance without adding history", () => {
    const next = confirmBalance(account("a1", { balance: 10, balanceHistory: [] }), "2026-12-22T10:00:00.000Z");
    expect(next).toMatchObject({ balance: 10, balanceHistory: [], balanceUpdatedOn: "2026-12-22T10:00:00.000Z" });
  });
});
