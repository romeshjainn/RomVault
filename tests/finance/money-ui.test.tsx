// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateVaultKey } from "@/lib/crypto/keys";
import { resetShownAmounts } from "@/lib/show-amounts";
import type { BankAccount, CreditCard } from "@/lib/types";
import { account, creditCard } from "../relations/fixtures";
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
const { QuickUpdateView } = await import("@/components/money/quick-update-view");
const { BankAccountsView } = await import("@/components/bank-accounts/bank-accounts-view");
const { CreditCardsView } = await import("@/components/credit-cards/credit-cards-view");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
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

function button(name: string, from: ParentNode = document) {
  const found = [...from.querySelectorAll<HTMLElement>("button, [role=menuitem]")].find(
    (el) => (el.getAttribute("aria-label") ?? el.textContent ?? "").trim() === name
  );
  if (!found) throw new Error(`No button "${name}"`);
  return found;
}

const click = (el: HTMLElement) => act(async () => el.click());

async function type(id: string, value: string) {
  await act(async () => {
    const field = document.getElementById(id) as HTMLInputElement;
    valueSetter.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function modeButton(id: string, name: string) {
  let el = document.getElementById(id)!.parentElement;
  while (el && !el.querySelector("[aria-pressed]")) el = el.parentElement;
  return [...el!.querySelectorAll<HTMLElement>("[aria-pressed]")].find((option) => option.textContent === name)!;
}

const spentToggle = (id: string) => modeButton(id, "Spent");

const submit = (formId: string) => act(async () => (document.getElementById(formId) as HTMLFormElement).requestSubmit());

async function key(id: string, name: string) {
  await act(async () => {
    document.getElementById(id)!.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  });
}

async function edit(id: string, value: string) {
  await act(async () => document.getElementById(id)!.focus());
  await type(id, value);
}

const row = (section: string) => container.querySelector<HTMLElement>(`#${section} li button`)!;

const press = (el: HTMLElement) =>
  act(async () => {
    el.focus();
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });

async function choose(triggerId: string, option: string) {
  await press(document.getElementById(triggerId)!);
  const item = [...document.querySelectorAll<HTMLElement>("[role=option]")].find((el) => el.textContent?.trim() === option || el.textContent?.trim().startsWith(`${option}₹`));
  if (!item) throw new Error(`No option "${option}"`);
  await press(item);
}

const total = () => container.querySelector('[aria-label="Total money"]')!.textContent;

describe("total money overview", () => {
  it("adds, updates inline, deletes and restores an item, updating the total each time", async () => {
    await render(<MoneyOverviewView />, [account("a1", { balance: 1000 })]);
    expect(total()).toContain("₹1,000");

    await click(button("Add"));
    await click(button("Stock"));
    await type("money-name", "Infosys");
    await type("money-amount", "2500.50");
    await submit("money-form");
    expect(vault().holdings).toMatchObject([{ kind: "stock", name: "Infosys", amount: 2500.5 }]);
    expect(vault().holdings[0].balanceUpdatedOn).toBeTruthy();
    expect(total()).toContain("₹3,500.5");

    const { id } = vault().holdings[0];
    await click(row("investments"));
    expect(document.activeElement?.id).toBe(`balance-${id}`);
    await type(`balance-${id}`, "3,000");
    await key(`balance-${id}`, "Enter");
    expect(vault().holdings).toMatchObject([{ name: "Infosys", amount: 3000, balanceHistory: [{ from: 2500.5, to: 3000 }] }]);
    expect(total()).toContain("₹4,000");
    expect(document.getElementById(`balance-${id}`)).toBeNull();

    await press(button("Actions for Infosys"));
    await click(button("Delete"));
    expect(document.querySelector("[role=alertdialog]")).toBeNull();
    expect(total()).toContain("₹1,000");

    const undo = toast.success.mock.lastCall![1].action.onClick as () => void;
    await act(async () => undo());
    expect(total()).toContain("₹4,000");
    await act(async () => {
      await vi.waitFor(() => expect(engine.enqueued.filter((change) => change.collection === "holdings")).toHaveLength(4));
    });
    expect(JSON.stringify(engine.enqueued)).not.toContain("Infosys");
  });

  it("needs only a name and an amount, with invested amount optional", async () => {
    await render(<MoneyOverviewView />, [account("seed", { balance: 1 })]);
    await click(button("Add to PF & investments"));
    expect(document.querySelectorAll("#money-form input")).toHaveLength(3);
    await submit("money-form");
    expect(document.getElementById("money-name-error")?.textContent).toBe("Enter a name");
    expect(document.getElementById("money-amount-error")?.textContent).toBe("Enter an amount");
    expect(document.getElementById("money-invested-error")).toBeNull();
    expect(vault().holdings).toEqual([]);
  });

  it("adds a bank account from just a bank and a balance", async () => {
    await render(<MoneyOverviewView />, [], [creditCard("seed", undefined, { outstanding: 0 })]);
    await click(button("Add to Bank accounts"));
    await choose("money-bank", "SState Bank of India");
    await type("money-amount", "900");
    await submit("money-form");
    expect(vault().bankAccounts).toMatchObject([{ bank: "sbi", balance: 900, accountNumber: "", primary: true }]);
    expect(total()).toContain("₹900");
  });

  it("adds a credit card from its name and outstanding, and treats it as owed", async () => {
    await render(<MoneyOverviewView />, [account("a1", { balance: 1000 })]);
    await click(button("Add to Credit cards"));
    await choose("money-bank", "SState Bank of India");
    await type("money-name", "Travel");
    await type("money-amount", "300");
    await type("money-limit", "5000");
    await submit("money-form");
    expect(vault().creditCards).toMatchObject([{ nickname: "Travel", outstanding: 300, creditLimit: 5000 }]);
    expect(total()).toContain("Total money₹1,000.00");
    expect(total()).toContain("Credit cardsOwed₹300.00");
    expect(total()).toContain("Left after paying your dues₹700");
    expect(container.querySelector("#cards")!.textContent).toContain("₹4,700.00 available");
  });

  it("shows a card surplus as money you have without hiding another card's debt", async () => {
    await render(
      <MoneyOverviewView />,
      [account("a1", { balance: 1000 })],
      [creditCard("c1", undefined, { nickname: "Travel", outstanding: -600 }), creditCard("c2", undefined, { nickname: "Shop", outstanding: 300 })]
    );
    const cardsSection = container.querySelector("#cards")!.textContent;
    expect(cardsSection).toContain("₹600.00 credit balance");
    expect(cardsSection).not.toContain("-₹600");
    expect(total()).toContain("Credit cardsOwed₹300.00");
    expect(total()).toContain("Credit balance ₹600.00");
    expect(total()).toContain("Left after paying your dues₹1,300.00");
  });

  it("updates a bank balance inline, undoes it, and follows bank account deletion", async () => {
    await render(<MoneyOverviewView />, [account("a1", { balance: 1000, holder: "Asha Rao" })]);
    await click(row("bank"));
    await type("balance-a1", "1500");
    await act(async () => document.getElementById("balance-a1")!.blur());
    expect(total()).toContain("₹1,500");
    expect(vault().bankAccounts[0]).toMatchObject({ balance: 1500, holder: "Asha Rao" });
    const undo = toast.success.mock.lastCall![1].action.onClick as () => void;
    await act(async () => undo());
    expect(vault().bankAccounts[0]).toEqual(account("a1", { balance: 1000, holder: "Asha Rao", accountNumber: "••••••••••5678" }));
    await act(async () => void vault().actions.remove("bankAccounts", "a1"));
    expect(container.textContent).toContain("Add your money");
  });

  it("cancels on Escape, ignores a cleared or unchanged amount, and saves nothing", async () => {
    await render(<MoneyOverviewView />, [account("a1", { balance: 1000 })]);
    for (const [value, name] of [["5000.", "Escape"], ["", "Enter"], ["1,000", "Enter"]]) {
      await click(row("bank"));
      await type("balance-a1", value);
      await key("balance-a1", name);
      expect(document.getElementById("balance-a1")).toBeNull();
    }
    expect(vault().bankAccounts[0].balance).toBe(1000);
    expect(engine.enqueued).toHaveLength(0);
  });

  it("keeps the field open when the amount isn't valid", async () => {
    await render(<MoneyOverviewView />, [account("a1", { balance: 1000 })]);
    await click(row("bank"));
    await type("balance-a1", "10.999");
    await key("balance-a1", "Enter");
    expect(document.getElementById("balance-a1-error")?.textContent).toBe("Use at most 2 decimal places");
    expect(vault().bankAccounts[0].balance).toBe(1000);
  });

  it("opens the add form from a quick add link and keeps cash as one amount", async () => {
    await render(<MoneyOverviewView startAdding />);
    await click(button("Cash"));
    expect(document.getElementById("money-name")).toBeNull();
    await type("money-amount", "500");
    await submit("money-form");
    expect(vault().holdings).toMatchObject([{ id: "cash", kind: "cash", name: "Cash", amount: 500 }]);
    expect(container.querySelector("#wallets")!.textContent).toContain("Cash");
    await click(button("Add"));
    expect(() => button("Cash", document.querySelector("#money-form")!)).toThrow();
  });

  it("shows how the amount left after dues adds up, without repeating total money as a tile", async () => {
    await render(<MoneyOverviewView />, [account("a1", { balance: 1000 })], [creditCard("c1", undefined, { outstanding: 300 })]);
    const lines = [...container.querySelectorAll('[aria-label="How this adds up"] li')].map((li) => li.textContent);
    expect(lines).toEqual(["Total money₹1,000.00", "−minus Owed on cards₹300.00"]);
    expect([...container.querySelectorAll('[aria-label="Total money"] dt')].map((dt) => dt.textContent)).toEqual(["Credit cards", "Salary"]);
    expect(container.querySelector('a[href="/notes/dates"]')!.textContent).toBe("Set up salary");
  });

  it("marks tiles left out of the total and names what isn't counted", async () => {
    await render(<MoneyOverviewView />, [account("a1", { balance: 1000 })]);
    await act(async () => {
      await vault().actions.save("holdings", { id: "w1", kind: "wallet", name: "Paytm", amount: 200 });
      await vault().actions.save("holdings", { id: "cash", kind: "cash", name: "Cash", amount: 50 });
      await vault().actions.save("holdings", { id: "f1", kind: "mutual-fund", name: "Index", amount: 5000 });
      vault().actions.setPreference("moneyExcluded", ["investments", "cash"]);
    });
    const tiles = Object.fromEntries([...container.querySelectorAll('[aria-label="Total money"] dl > div')].map((tile) => [tile.querySelector("dt")!.textContent, tile.querySelector("dd")!.textContent]));
    expect(total()).toContain("Total money₹1,200");
    expect(tiles["Wallet balance"]).toBe("₹200.00Cash not counted");
    expect(tiles.Investments).toBe("₹5,000.00Not in total");
    expect(tiles.PF).toBeUndefined();
    expect(total()).toContain("Investments and cash not counted.");
    await click(button("Change"));
    expect(document.activeElement?.id).toBe("money-controls-trigger");
  });

  it("saves an inline edit from the tick button and labels the update modes", async () => {
    await render(<MoneyOverviewView />, [account("a1", { balance: 1000 })]);
    await click(row("bank"));
    expect([...container.querySelectorAll("#bank [aria-pressed]")].map((el) => el.textContent)).toEqual(["Set balance", "Spent"]);
    await click(spentToggle("balance-a1"));
    await type("balance-a1", "100");
    await click(container.querySelector<HTMLElement>('#bank button[aria-label^="Save "]')!);
    expect(vault().bankAccounts[0].balance).toBe(900);
    expect(document.getElementById("balance-a1")).toBeNull();
  });

  it("lists the six categories in order, tags assets and liabilities and shows debit cards as info only", async () => {
    await render(<MoneyOverviewView />, [account("a1", { balance: 1000 })]);
    const headings = [...container.querySelectorAll("section h2")].map((h) => h.textContent);
    expect(headings.filter((h) => h && h !== "Total money" && h !== "Your money")).toEqual(
      expect.arrayContaining(["Bank accounts", "Credit cards", expect.stringContaining("Debit cards"), "Wallets", "PF & investments", "Money owed"])
    );
    expect(container.querySelector("#debit-cards")!.textContent).toContain("Details only");
    expect(container.querySelector("#debit-cards")!.textContent).not.toContain("₹");
    expect(container.querySelector("#bank")!.textContent).toContain("Counted in your total");
    expect(container.querySelector("#cards")!.textContent).toContain("Money you owe");
  });

  it("reorders categories with the arrows, saves the order and restores the default", async () => {
    await render(<MoneyOverviewView />, [account("seed", { balance: 1 })]);
    const order = () => [...container.querySelectorAll("#bank, #cards, #debit-cards, #wallets, #investments, #money-owed")].map((el) => el.id);
    expect(order()[0]).toBe("bank");

    await click(button("Reorder"));
    expect(button("Move Bank accounts up").hasAttribute("disabled")).toBe(true);
    await click(button("Move Bank accounts down"));
    expect(vault().preferences.moneyOrder?.slice(0, 2)).toEqual(["credit-cards", "bank-accounts"]);
    expect(container.querySelector("[role=status]")!.textContent).toContain("Bank accounts moved to position 2 of 6");

    await click(button("Done"));
    expect(order().slice(0, 2)).toEqual(["cards", "bank"]);

    await click(button("Reorder"));
    await click(button("Restore default order"));
    await click(button("Done"));
    expect(order()[0]).toBe("bank");
    expect(vault().preferences.moneyOrder?.[0]).toBe("bank-accounts");
  });
});

describe("quick update", () => {
  const accounts = [account("a1", { balance: 1000, nickname: "Salary" })];
  const cards = [creditCard("c1", undefined, { outstanding: 400, minimumDue: 200 })];

  it("updates every balance from one screen with Enter moving to the next", async () => {
    await render(<QuickUpdateView />, accounts, cards);
    await edit("quick-a1", "1500");
    await key("quick-a1", "Enter");
    expect(vault().bankAccounts[0].balance).toBe(1500);
    expect(document.activeElement?.id).toBe("quick-cash");

    await type("quick-cash", "250");
    await key("quick-cash", "Enter");
    expect(vault().holdings).toMatchObject([{ id: "cash", kind: "cash", amount: 250 }]);
    expect(document.activeElement?.id).toBe("quick-c1");

    await type("quick-c1", "100");
    await key("quick-c1", "Enter");
    expect(vault().creditCards[0]).toMatchObject({ outstanding: 100, minimumDue: 100, balanceHistory: [{ from: 400, to: 100 }] });
    expect(total()).toContain("₹1,650.00Left after dues · ₹1,750.00 total money");
    await act(async () => {
      await vi.waitFor(() =>
        expect(engine.enqueued.filter((change) => change.collection !== "transactions").map((change) => change.collection)).toEqual([
          "bankAccounts",
          "holdings",
          "creditCards",
        ]),
      );
    });
  });

  it("subtracts what was spent from a bank balance and adds it to a card's outstanding", async () => {
    await render(<QuickUpdateView />, accounts, cards);
    await act(async () => document.getElementById("quick-a1")!.focus());
    await click(spentToggle("quick-a1"));
    await type("quick-a1", "250.50");
    await key("quick-a1", "Enter");
    expect(vault().bankAccounts[0].balance).toBe(749.5);

    await act(async () => document.getElementById("quick-c1")!.focus());
    await click(spentToggle("quick-c1"));
    await type("quick-c1", "100");
    await key("quick-c1", "Enter");
    expect(vault().creditCards[0].outstanding).toBe(500);
  });

  it("shows total money in the bar when there are no dues", async () => {
    await render(<QuickUpdateView />, accounts);
    expect(total()).toBe("₹1,000.00Total money");
  });

  it("records a payment larger than a card's outstanding as a surplus", async () => {
    await render(<QuickUpdateView />, [], cards);
    await act(async () => document.getElementById("quick-c1")!.focus());
    await click(modeButton("quick-c1", "Paid off"));
    await type("quick-c1", "1000");
    await key("quick-c1", "Enter");
    expect(vault().creditCards[0]).toMatchObject({ outstanding: -600, minimumDue: 0 });
    expect(container.querySelector("s")!.textContent).toContain("₹400");

    await act(async () => document.getElementById("quick-c1")!.focus());
    expect((document.getElementById("quick-c1") as HTMLInputElement).value).toBe("");
    await act(async () => document.getElementById("quick-c1")!.blur());
    expect(vault().creditCards[0].outstanding).toBe(-600);
  });

  it("rejects spending more than the balance", async () => {
    await render(<QuickUpdateView />, accounts);
    await act(async () => document.getElementById("quick-a1")!.focus());
    await click(spentToggle("quick-a1"));
    await type("quick-a1", "2000");
    await key("quick-a1", "Enter");
    expect(container.textContent).toContain("more than the balance");
    expect(vault().bankAccounts[0].balance).toBe(1000);
  });

  it("undoes a row back to exactly what it was", async () => {
    await render(<QuickUpdateView />, accounts);
    await edit("quick-a1", "5");
    await act(async () => document.getElementById("quick-a1")!.blur());
    expect(container.querySelector("s")!.textContent).toContain("₹1,000");
    await click(container.querySelector<HTMLElement>('[aria-label^="Undo Salary"]')!);
    expect(vault().bankAccounts[0]).toEqual({ ...accounts[0], accountNumber: "••••••••••5678" });
  });

  it("saves what was typed if the screen closes before moving on", async () => {
    await render(<QuickUpdateView />, accounts);
    await edit("quick-a1", "777");
    await act(async () => {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    });
    expect(vault().bankAccounts[0].balance).toBe(777);
    await act(async () => {
      await vi.waitFor(() => expect(engine.enqueued.map((change) => change.collection)).toEqual(["bankAccounts", "transactions"]));
    });
    await act(async () => document.getElementById("quick-a1")!.blur());
    expect(engine.enqueued).toHaveLength(2);
  });

  it.each([
    ["spent", 900],
    ["paid", 200],
  ])("applies %s once when the app is hidden mid-entry", async (mode, expected) => {
    await render(<QuickUpdateView />, accounts, cards);
    const id = mode === "paid" ? "quick-c1" : "quick-a1";
    await act(async () => document.getElementById(id)!.focus());
    await click(modeButton(id, mode === "paid" ? "Paid off" : "Spent"));
    await type(id, mode === "paid" ? "200" : "100");
    await act(async () => {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    });
    await act(async () => document.getElementById(id)!.blur());
    expect(mode === "paid" ? vault().creditCards[0].outstanding : vault().bankAccounts[0].balance).toBe(expected);
  });

  it("keeps hidden amounts out of the fields until one is focused", async () => {
    await render(<QuickUpdateView />, accounts);
    await click(button("Hide amounts"));
    const field = document.getElementById("quick-a1") as HTMLInputElement;
    expect(field.value).toBe("");
    expect(container.textContent).not.toContain("1,000");
    await act(async () => field.focus());
    expect(field.value).toBe("1,000");
    await act(async () => field.blur());
    expect(field.value).toBe("");
    expect(vault().bankAccounts[0].balance).toBe(1000);
  });

  it("moves bank money to cash without changing the total", async () => {
    await render(<QuickUpdateView />, accounts);
    const bank = container.querySelector("label")!.textContent!;
    await click(button("Move money"));
    await choose("move-from", bank);
    await choose("move-to", "Cash");
    await type("move-amount", "1000.01");
    await submit("move-money-form");
    expect(document.getElementById("move-amount-error")?.textContent).toMatch(/has only ₹1,000/);
    await type("move-amount", "250.25");
    await submit("move-money-form");
    expect(vault().bankAccounts[0].balance).toBe(749.75);
    expect(vault().holdings).toMatchObject([{ id: "cash", kind: "cash", name: "Cash", amount: 250.25 }]);
    expect(total()).toContain("₹1,000");
  });
});

describe("updating from the account and card screens", () => {
  const bare = creditCard("c1", undefined, {
    number: "",
    expiry: "",
    network: undefined,
    statementDay: undefined,
    dueDay: undefined,
    creditLimit: 1000,
    outstanding: 400,
  });

  it("updates a bank balance on its own screen and keeps the history", async () => {
    await render(<BankAccountsView />, [account("a1", { balance: 1000, accountNumber: "", ifsc: "" })]);
    await click([...container.querySelectorAll<HTMLElement>("#strip-panel button")].find((el) => el.textContent?.startsWith("Update"))!);
    await type("balance-a1", "1200");
    await key("balance-a1", "Enter");
    expect(vault().bankAccounts[0].balance).toBe(1200);
    expect(container.textContent).toContain("Balance history");
  });

  it("works for a card without a number or billing dates", async () => {
    await render(<CreditCardsView />, [], [bare]);
    expect(container.textContent).toContain("₹600.00 available");
    expect(container.querySelector("[role=tablist][data-slot=tabs-list]")).toBeNull();
    await click([...container.querySelectorAll<HTMLElement>("#strip-panel button")].find((el) => el.textContent?.includes("update amount owed"))!);
    await type("balance-c1", "900");
    await key("balance-c1", "Enter");
    expect(container.textContent).toContain("₹100.00 available");
    expect(vault().creditCards[0].outstanding).toBe(900);
  });

  it("shows a card surplus on its own screen and leaves it out of the amount owed", async () => {
    await render(<CreditCardsView initialId="c1" />, [], [{ ...bare, outstanding: -250 }, creditCard("c2", undefined, { outstanding: 300 })]);
    expect(container.textContent).toContain("₹300.00 owed across 2 cards");
    expect(container.querySelector("#strip-panel")!.textContent).toContain("₹250.00 credit balance");
    expect(container.querySelector("#strip-panel")!.textContent).toContain("₹1,250.00 available");
  });

  it("opens a bare card's details", async () => {
    await render(<CreditCardsView initialId="c1" />, [], [bare]);
    expect(container.querySelector("#strip-panel")!.textContent).toContain("₹600.00 available");
    await click(button("Clear amount owed"));
    expect(vault().creditCards[0].outstanding).toBe(0);
  });
});
