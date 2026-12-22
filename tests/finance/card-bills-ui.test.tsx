// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateVaultKey } from "@/lib/crypto/keys";
import type { BankAccount, CreditCard } from "@/lib/types";
import { account, creditCard } from "../relations/fixtures";
import { createFakeEngine, createFakeServices, encryptedRow, USER_ID } from "../store/fake-engine";

vi.mock("@/app/(auth)/actions", () => ({ signOut: async () => undefined, getLoginParams: async () => ({ mode: "legacy" }) }));
vi.mock("@/app/(app)/settings/actions", () => ({ changeAccountPassword: async () => ({ status: "idle" }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/vault/session-provider", () => ({
  useVaultSession: () => ({ status: "unlocked", userId: USER_ID, getVaultKey: () => null, lock: () => undefined, onLock: () => () => undefined }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined, prefetch: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), dismiss: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), toast) }));

const { VaultStoreProvider, useVault } = await import("@/lib/vault-store");
const { DashboardView } = await import("@/components/dashboard/dashboard-view");
const { CreditCardDetails } = await import("@/components/credit-cards/credit-card-details");
const { MoneyOverviewView } = await import("@/components/money/money-overview-view");
const { ReminderSettings } = await import("@/components/settings/reminder-settings");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const bill = { id: "b1", statementDate: "2026-12-05", dueDate: "2026-12-25", amount: 1200 };
const probe: { vault?: ReturnType<typeof useVault> } = {};
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  toast.success.mockClear();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 22, 12) });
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
  vi.useRealTimers();
});

function Probe({ onVault }: { onVault: (value: ReturnType<typeof useVault>) => void }) {
  onVault(useVault());
  return null;
}

async function render(view: React.ReactNode, cards: CreditCard[] = [], accounts: BankAccount[] = []) {
  const key = await generateVaultKey();
  const engine = createFakeEngine([
    await encryptedRow(key, "preferences", { maskByDefault: false }, { id: "preferences" }),
    ...(await Promise.all(cards.map((item) => encryptedRow(key, "creditCards", item as unknown as Record<string, unknown>)))),
    ...(await Promise.all(accounts.map((item) => encryptedRow(key, "bankAccounts", item as unknown as Record<string, unknown>)))),
  ]);
  const deps = { userId: USER_ID, getVaultKey: () => key, createEngine: () => engine, createServices: () => createFakeServices() };
  await act(async () => {
    root.render(
      <VaultStoreProvider deps={deps}>
        <Probe onVault={(value) => (probe.vault = value)} />
        {view}
      </VaultStoreProvider>
    );
  });
  await act(async () => {
    await vi.waitFor(() => expect(probe.vault!.creditCards).toHaveLength(cards.length));
  });
}

const button = (name: string) =>
  [...document.querySelectorAll("button")].find((node) => (node.getAttribute("aria-label") ?? node.textContent?.trim()) === name)!;
const click = (name: string) => act(async () => button(name).click());
const billSection = () => [...document.querySelectorAll("section")].find((node) => node.textContent?.includes("Credit card bills"))!;
const saved = () => probe.vault!.creditCards[0];

describe("dashboard bills", () => {
  it("shows the bill, not the outstanding, and settles it with undo", async () => {
    await render(<DashboardView />, [creditCard("c1", undefined, { outstanding: 5000, statements: [bill] })]);
    const section = billSection();
    expect(section.textContent).toContain("Credit card bills");
    expect(section.querySelector("a")?.getAttribute("aria-label")).toContain("3 days left");
    expect(section.textContent).toContain("₹1,200");
    expect(section.textContent).not.toContain("₹5,000");
    expect(container.textContent).toContain("Credit card dues");

    await click("Mark Rewards as paid");
    expect(saved()).toMatchObject({ outstanding: 3800, statements: [{ id: "b1", paidOn: "2026-12-22" }] });
    expect(billSection()).toBeUndefined();

    await act(async () => toast.success.mock.calls[0][1].action.onClick());
    expect(saved().outstanding).toBe(5000);
    expect(saved().statements![0].paidOn).toBeUndefined();
  });

  it("records a generated bill from its cycle dates", async () => {
    await render(<DashboardView />, [creditCard("c1", undefined, { outstanding: 5000, balanceUpdatedOn: "2026-12-10" })]);
    await click("Add bill for Rewards");
    const dialog = document.querySelector('[role="dialog"]')!;
    const [amount, statementDate, dueDate] = [...dialog.querySelectorAll("input")];
    expect([statementDate.value, dueDate.value]).toEqual(["05-12-2026", "25-12-2026"]);
    await click("Add bill");
    expect(amount.getAttribute("aria-invalid")).toBe("true");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(amount, "2400");
      amount.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click("Add bill");
    expect(saved()).toMatchObject({ outstanding: 5000, statements: [{ statementDate: "2026-12-05", dueDate: "2026-12-25", amount: 2400 }] });
  });

  it("stays away when there are no credit cards", async () => {
    await render(<DashboardView />);
    expect(container.textContent).not.toContain("Credit card bills");
  });
});

describe("paying a bill from an account", () => {
  const owned = (extra: Partial<CreditCard> = {}) => creditCard("c1", undefined, { outstanding: 5000, statements: [bill], ...extra });
  const bank = account("a1", { balance: 9000, balanceUpdatedOn: "2026-12-01T06:00:00.000Z" });
  const autopay = { autopay: true, autopayAccountId: "a1" };
  const balance = () => probe.vault!.bankAccounts[0].balance;

  it("suggests the autopay account, debits it once on a double tap and undoes everything", async () => {
    await render(<DashboardView />, [owned(autopay)], [bank]);
    await click("Mark Rewards as paid");
    expect(saved().outstanding).toBe(5000);
    expect(document.querySelector("#pay-bill-account")!.textContent).toContain("Salary");
    const submit = button("Mark paid");
    await act(async () => {
      submit.click();
      submit.click();
    });
    await act(async () => void (await vi.waitFor(() => expect(balance()).toBe(7800))));
    expect(saved()).toMatchObject({ outstanding: 3800, statements: [{ paidOn: "2026-12-22", paidFromAccountId: "a1" }] });
    expect(probe.vault!.transactions).toHaveLength(2);
    await act(async () => void (await vi.waitFor(() => expect(toast.success).toHaveBeenCalled())));

    await act(async () => toast.success.mock.calls[0][1].action.onClick());
    await act(async () => void (await vi.waitFor(() => expect(balance()).toBe(9000))));
    expect(saved().outstanding).toBe(5000);
    expect(saved().statements![0]).toEqual(bill);
  });

  it("leaves the bank alone when no balance should be adjusted", async () => {
    await render(<DashboardView />, [owned()], [bank]);
    await click("Mark Rewards as paid");
    expect(document.querySelector("#pay-bill-account")!.textContent).toContain("Don't adjust a balance");
    await click("Mark paid");
    expect(saved()).toMatchObject({ outstanding: 3800, statements: [{ paidOn: "2026-12-22" }] });
    expect(saved().statements![0].paidFromAccountId).toBeUndefined();
    expect(balance()).toBe(9000);
  });

  it("marks paid in one tap when no account has a balance", async () => {
    await render(<DashboardView />, [owned()], [account("a1")]);
    await click("Mark Rewards as paid");
    expect(document.querySelector("#pay-bill-account")).toBeNull();
    expect(saved().outstanding).toBe(3800);
  });

  it("asks whether autopay went through and lets the answer wait", async () => {
    const onMarkPaid = vi.fn();
    const late = { ...bill, statementDate: "2026-12-01", dueDate: "2026-12-20" };
    const noop = () => undefined;
    await render(
      <CreditCardDetails card={owned({ ...autopay, statements: [late] })} showAmounts onEdit={noop} onAddMissing={noop} onMarkPaid={onMarkPaid} onEditBill={noop} onDelete={noop} />
    );
    expect(container.textContent).toContain("Did it go through?");
    await click("Yes, paid");
    expect(onMarkPaid).toHaveBeenCalledWith(late);
    await click("Not yet");
    expect(container.textContent).not.toContain("Did it go through?");
    expect(button("Mark paid")).toBeDefined();
  });
});

describe("money utilization", () => {
  it("shows the combined limit, used, available and a warning", async () => {
    await render(<MoneyOverviewView />, [
      creditCard("c1", undefined, { creditLimit: 100000, outstanding: 60000 }),
      creditCard("c2", undefined, { creditLimit: 100000, outstanding: 10000 }),
      creditCard("c3", undefined, { creditLimit: 0, outstanding: 10 }),
    ]);
    const section = document.querySelector('[data-slot="credit-utilization"]')!;
    for (const text of ["35%", "₹1,30,000", "₹2,00,000", "1 card without a limit not counted", "30%"]) expect(section.textContent).toContain(text);
    expect(section.querySelector('[role="meter"], [role="progressbar"]')!.getAttribute("aria-valuetext")).toBe("35% used");
  });
});

describe("reminder settings", () => {
  it("stores timing and switching off", async () => {
    await render(<ReminderSettings />);
    await click("3 days before");
    expect(probe.vault!.preferences.cardReminders).toEqual({ enabled: true, days: [5, 1, 0], hour: 9 });
    expect(button("3 days before").getAttribute("aria-pressed")).toBe("false");
    await click("Payment reminders");
    expect(probe.vault!.preferences.cardReminders?.enabled).toBe(false);
    expect(container.textContent).not.toContain("Remind me");
  });
});
