// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateVaultKey } from "@/lib/crypto/keys";
import type { VaultCollection } from "@/lib/sync/types";
import { account, creditCard, debitCard } from "../relations/fixtures";
import { createFakeEngine, createFakeServices, encryptedRow, USER_ID } from "../store/fake-engine";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined, prefetch: () => undefined }),
  usePathname: () => "/",
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/vault/session-provider", () => ({
  useVaultSession: () => ({ status: "unlocked", userId: USER_ID, getVaultKey: () => null, lock: () => undefined, onLock: () => () => undefined }),
}));
vi.mock("@/components/cards/card-scanner", () => ({ CardScanner: () => null }));
const toast = vi.hoisted(() => ({ success: vi.fn(), dismiss: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), toast) }));

const { VaultStoreProvider, useVault } = await import("@/lib/vault-store");
const { CreditCardsView } = await import("@/components/credit-cards/credit-cards-view");
const { DebitCardsView } = await import("@/components/debit-cards/debit-cards-view");
const { BankAccountsView } = await import("@/components/bank-accounts/bank-accounts-view");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const probe: { vault?: ReturnType<typeof useVault> } = {};
const vault = () => probe.vault!;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  toast.error.mockClear();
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
});

function Probe({ onVault }: { onVault: (value: ReturnType<typeof useVault>) => void }) {
  onVault(useVault());
  return null;
}

type Seed = { collection: VaultCollection; data: Record<string, unknown> };

async function render(view: React.ReactNode, seeds: Seed[], maskByDefault = true) {
  const key = await generateVaultKey();
  const engine = createFakeEngine([
    await encryptedRow(key, "preferences", { maskByDefault }, { id: "preferences" }),
    ...(await Promise.all(seeds.map(({ collection, data }) => encryptedRow(key, collection, data)))),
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
      for (const collection of ["creditCards", "debitCards", "bankAccounts"] as const) {
        expect(vault()[collection]).toHaveLength(seeds.filter((seed) => seed.collection === collection).length);
      }
      expect(vault().preferences.maskByDefault).toBe(maskByDefault);
    });
  });
}

function button(name: string, prefix = false) {
  const found = [...document.querySelectorAll<HTMLElement>("button")].find((el) => {
    const label = (el.getAttribute("aria-label") ?? el.textContent ?? "").trim();
    return prefix ? label.startsWith(name) : label === name;
  });
  if (!found) throw new Error(`No button "${name}"`);
  return found;
}

const click = (el: HTMLElement) => act(async () => el.click());

async function settle(check: () => unknown) {
  await vi.waitFor(
    async () => {
      await act(async () => undefined);
      await check();
    },
    { timeout: 5000 }
  );
}

const text = () => document.body.textContent ?? "";

const menuItems = () => [...document.querySelectorAll<HTMLElement>("[role=menuitem]")];

async function openMenu(name: string) {
  await act(async () => {
    button(name).dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
  });
  await settle(() => expect(menuItems().length).toBeGreaterThan(0));
}


const tab = () => document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')!;
const headings = () => [...document.querySelectorAll("#strip-panel h3")].map((node) => [...node.childNodes].find((child) => child.nodeType === Node.TEXT_NODE)?.textContent);

describe("bank account screen", () => {
  const full = account("a1", {
    jointHolder: "Joint Person",
    upiId: "salary@hdfc",
    micr: "560240002",
    swift: "HDFCINBB",
    customerId: "C-998",
    nominee: "Nominee Name",
    openedOn: "2020-01-15",
    branchAddress: "1 MG Road",
    customFields: [{ id: "f1", label: "Relationship manager", value: "Asha" }],
    balanceHistory: [{ at: "2026-12-01T10:00:00.000Z", from: 100, to: 200 }],
  });

  it("flips the card to its account details and shows every detail in four sections without accordions", async () => {
    await render(<BankAccountsView />, [{ collection: "bankAccounts", data: full }]);
    expect(document.querySelector("[data-logo=hdfc]")).not.toBeNull();
    expect(document.querySelector("#strip-panel [data-state][data-orientation=vertical]")).toBeNull();
    expect(headings().slice(0, 4)).toEqual(["Overview", "Account information", "Custom fields", "Additional details"]);

    const panel = document.getElementById("strip-panel")!.textContent!;
    for (const text of ["Joint Person", "salary@hdfc", "560240002", "HDFCINBB", "C-998", "Nominee Name", "15-01-2020", "1 MG Road", "Main", "Relationship manager", "Balance history", "Current balance"]) {
      expect(panel).toContain(text);
    }

    expect(text()).not.toContain("5010 0012 3456 78");
    await click(tab());
    await settle(() => expect(text()).toContain("5010 0012 3456 78"));
    expect(text()).toContain("HDFC0000001");
    await click(button("Hide account details"));
    expect(text()).not.toContain("5010 0012 3456 78");
  });

  it("hides empty fields and offers to add the missing ones", async () => {
    await render(<BankAccountsView />, [{ collection: "bankAccounts", data: account("a1") }], false);
    const labels = [...document.querySelectorAll("#strip-panel dt")].map((el) => el.textContent);
    expect(labels).toEqual(expect.arrayContaining(["Account number", "IFSC (branch code)", "Account holder", "Branch"]));
    expect(labels).not.toContain("UPI ID");
    expect(labels).not.toContain("Nominee");
    expect(document.getElementById("strip-panel")!.textContent).not.toContain("—");
    await click(button("Add missing details", true));
    await settle(() => expect(document.getElementById("bank-nominee")).not.toBeNull());
  });

  it("names the debit cards that go with an account in the delete action", async () => {
    await render(<BankAccountsView />, [
      { collection: "bankAccounts", data: account("a1") },
      { collection: "debitCards", data: debitCard("d1", "a1") },
      { collection: "debitCards", data: debitCard("d2", "a1") },
    ]);
    await act(async () => {
      button("More actions").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
    });
    await settle(() => expect(text()).toContain("Delete account and 2 debit cards"));
  });

  it("shares a masked summary by default, with a preview and the full details only on request", async () => {
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    await render(<BankAccountsView />, [{ collection: "bankAccounts", data: account("a1") }], false);
    await openMenu("More actions");
    await click(menuItems().find((el) => el.textContent === "Share details")!);
    const preview = () => document.querySelector('[aria-labelledby="bank-share-form-preview-label"]')?.textContent ?? "";
    await settle(() => expect(preview()).toBe("Bank: HDFC Bank\nAccount ending 5678\nIFSC: HDFC0000001"));
    expect(text()).toContain("Shared text isn't cleared automatically.");
    await click(document.querySelector<HTMLInputElement>('input[value="receiving"]')!);
    expect(preview()).toBe("Account holder: Test Holder\nAccount number: 50100012345678\nIFSC: HDFC0000001\nBank: HDFC Bank\nBranch: Main");
  });

  it("ties the balance to its account in the overview", async () => {
    await render(<BankAccountsView />, [{ collection: "bankAccounts", data: account("a1", { balance: 2500 }) }], false);
    const overview = document.querySelector("#strip-panel section")!;
    expect(overview.textContent).toContain("HDFC Bank •••• 5678");
    expect(overview.textContent).toContain("₹2,500.00");
  });
});

describe("debit card screen", () => {
  it("puts the linked bank first and keeps custom fields reachable without accordions", async () => {
    await render(<DebitCardsView />, [
      { collection: "bankAccounts", data: account("a1") },
      { collection: "debitCards", data: debitCard("d1", "a1") },
    ]);
    expect(headings()).toEqual(["Overview", "Card information", "Custom fields", "Controls and limits", "Related items"]);
    const link = document.querySelector<HTMLAnchorElement>('#strip-panel a[href="/bank-accounts?id=a1"]')!;
    expect(link.textContent).toContain("Linked account");
    expect(link.textContent).toContain("HDFC Bank");
    expect(document.querySelector("#strip-panel [data-state][data-orientation=vertical]")).toBeNull();
    expect(button("Add field")).toBeTruthy();
  });

  it("shows only the controls that are set and opens the form at the missing ones", async () => {
    await render(<DebitCardsView />, [
      { collection: "bankAccounts", data: account("a1") },
      { collection: "debitCards", data: { ...debitCard("d1", "a1"), contactless: false, controls: { online: true }, atmLimit: 5000 } },
    ]);
    const panel = document.getElementById("strip-panel")!;
    expect(panel.textContent).toContain("Online transactions");
    expect(panel.textContent).toContain("ATM withdrawals");
    expect(panel.textContent).not.toContain("POS transactions");
    expect(panel.textContent).not.toContain("Not set");
    await click(button("Add controls and limits"));
    await settle(() => expect(text()).toContain("Card controls and limits"));
  });
});

describe("shared detail header", () => {
  const seeds: Seed[] = [
    { collection: "bankAccounts", data: account("a1", { primary: false }) },
    { collection: "debitCards", data: debitCard("d1", "a1") },
    { collection: "creditCards", data: creditCard("c1") },
  ];

  it.each([
    ["bank", <BankAccountsView key="b" />, "Edit account", "More actions", ["Copy full details", "Share details", "Make primary", "Delete account and 1 debit card"]],
    ["debit", <DebitCardsView key="d" />, "Edit HDFC Bank debit card", "More actions for HDFC Bank debit card", ["Copy summary", "Share summary", "Delete card"]],
    ["credit", <CreditCardsView key="c" />, "Edit Rewards", "More actions for Rewards", ["Copy summary", "Share summary", "Delete card"]],
  ])("keeps edit and the menu together on %s details", async (_kind, view, edit, menu, items) => {
    await render(view, seeds);
    expect(button(edit).parentElement).toBe(button(menu).parentElement);
    await openMenu(menu);
    expect(menuItems().map((el) => el.textContent)).toEqual(items);
  });
});

describe("card number in the details", () => {
  it.each([
    ["debit", <DebitCardsView key="d" />, "4111111111111111"],
    ["credit", <CreditCardsView key="c" />, "5500000000000004"],
  ])("reveals the %s card number on demand and hides it again", async (_kind, view, number) => {
    await render(view, [
      { collection: "bankAccounts", data: account("a1") },
      { collection: "debitCards", data: debitCard("d1", "a1") },
      { collection: "creditCards", data: creditCard("c1") },
    ]);
    const panel = () => document.getElementById("strip-panel")!.textContent;
    expect(panel()).toContain("Card number");
    expect(panel()).not.toContain(number);
    await click(button("Show Card number"));
    await settle(() => expect(panel()).toContain(number));
    await click(button("Hide Card number"));
    expect(panel()).not.toContain(number);
  });

  it("names the network once when the bank has the same name and offers the missing details", async () => {
    await render(<CreditCardsView />, [
      { collection: "creditCards", data: creditCard("c1", undefined, { bank: "other", bankName: "American Express", network: "amex", tier: "", annualFee: undefined }) },
    ]);
    expect(document.querySelector("#strip-panel h2 ~ p, #strip-panel div:has(> h2) + p")?.textContent).toBe("American Express •••• 0004");
    expect(document.getElementById("strip-panel")!.textContent).not.toContain("—");
    await click(button("Add missing details", true));
    await settle(() => expect(text()).toContain("Enter 0 if it's lifetime free"));
  });
});

describe("credit card filters and dues", () => {
  const visa = creditCard("c1", undefined, { nickname: "Visa One", network: "visa", outstanding: 0 });
  const amex = creditCard("c2", undefined, {
    nickname: "Amex Gold",
    network: "amex",
    outstanding: 5000,
    statements: [{ id: "b1", statementDate: "2030-01-05", dueDate: "2030-01-25", amount: 1200 }],
  });
  const bare = creditCard("c3", undefined, { nickname: "No Network", network: undefined });
  const seeds: Seed[] = [visa, amex, bare].map((data) => ({ collection: "creditCards", data }));
  const chips = () => [...document.querySelectorAll<HTMLElement>('[role=group][aria-label="Filter by bill status"] button')];
  const chip = (name: string) => chips().find((el) => el.textContent?.startsWith(name))!;
  const tabs = () => [...document.querySelectorAll<HTMLElement>('[role="tab"]')].map((el) => el.getAttribute("aria-label")!.split(",")[0]);

  it("offers status chips with counts, hiding empty ones, and filters the strip", async () => {
    await render(<CreditCardsView />, seeds, false);
    expect(chips().map((el) => el.textContent)).toEqual(["All3", "Has dues1", "Paid2"]);
    expect(tabs()).toHaveLength(3);
    await click(chip("Has dues"));
    expect(tabs()).toEqual(["Amex Gold"]);
    expect(chip("Has dues").getAttribute("aria-pressed")).toBe("true");
    await click(chip("Paid"));
    expect(tabs().sort()).toEqual(["No Network", "Visa One"]);
    await click(chip("All"));
    expect(tabs()).toHaveLength(3);
  });

  it("sums the cycle's dues, limits and utilisation above the cards", async () => {
    await render(<CreditCardsView />, seeds, false);
    const summary = document.querySelector<HTMLElement>('section[aria-label="Credit card summary"]')!;
    expect(summary.textContent).toContain("Due this cycle₹1,200.00");
    expect(summary.textContent).toContain("Total limit₹3,00,000.00");
    expect(summary.textContent).toContain("2%");
    expect(summary.querySelector('[role="meter"]')?.getAttribute("aria-valuenow")).toBe("2");
  });

  it("shows which account pays the bill on autopay", async () => {
    await render(
      <CreditCardsView initialId="c9" />,
      [
        { collection: "bankAccounts", data: account("a1") },
        { collection: "creditCards", data: creditCard("c9", "a1", { nickname: "Auto" }) },
      ],
      false
    );
    expect(document.getElementById("strip-panel")!.textContent).toContain("Autopay from Salary ·· 5678 on the 25th");
  });

  it("opens a deep-linked card whatever the filter would hide", async () => {
    await render(<CreditCardsView initialId="c2" />, seeds, false);
    expect(tab().getAttribute("aria-label")).toContain("Amex Gold");
    expect(document.querySelector("#strip-panel h2")?.textContent).toBe("Amex Gold");
  });

  it("shows the due amount and last payment due date against each card", async () => {
    await render(<CreditCardsView />, seeds, false);
    const captions = [...document.querySelectorAll<HTMLElement>('[role="tab"]')].map((el) => el.textContent ?? "");
    const amexCaption = captions.find((value) => value.includes("Amex Gold"))!;
    expect(amexCaption).toContain("₹1,200.00 due");
    expect(amexCaption).toContain("Last payment due 25-01-2030");
    expect(captions.find((value) => value.includes("Visa One"))).toContain("No dues");
    await click(chip("Has dues"));
    expect(document.getElementById("strip-panel")!.textContent).toContain("Last payment due date");
  });

  it("hides amounts in the strip when amounts are hidden", async () => {
    await render(<CreditCardsView />, seeds, true);
    const amexCaption = [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((el) => el.textContent?.includes("Amex Gold"))!;
    expect(amexCaption.textContent).not.toContain("1,200");
  });
});

describe("trends and use by card", () => {
  const panel = () => document.getElementById("strip-panel")!.textContent!;
  const history = [{ at: "2026-12-01T10:00:00.000Z", from: 100, to: 5000 }];

  it("lists each card's share of its limit, highest first", async () => {
    await render(
      <CreditCardsView />,
      [
        { collection: "creditCards", data: creditCard("c1", undefined, { nickname: "Low", outstanding: 3000 }) },
        { collection: "creditCards", data: creditCard("c2", undefined, { nickname: "High", outstanding: 50000 }) },
      ],
      false
    );
    const rows = [...document.querySelectorAll('section[aria-label="Credit card summary"] li')].map((row) => row.textContent);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain("High50%");
    expect(rows[1]).toContain("Low3%");
  });

  it("shows how the amount owed has moved only when amounts are shown", async () => {
    const seeds: Seed[] = [{ collection: "creditCards", data: creditCard("c1", undefined, { outstanding: 5000, balanceHistory: history }) }];
    await render(<CreditCardsView />, seeds, false);
    expect(panel()).toContain("Amount owed: +₹4,900.00");
    await act(async () => root.unmount());
    root = createRoot(document.body.appendChild(document.createElement("div")));
    await render(<CreditCardsView />, seeds, true);
    expect(panel()).not.toContain("Amount owed:");
  });

  it("says when each balance was updated in list view", async () => {
    await render(<BankAccountsView />, [{ collection: "bankAccounts", data: account("a1", { balance: 100, balanceUpdatedOn: "2026-01-01T10:00:00.000Z" }) }], false);
    await click(button("List"));
    expect(tab().textContent).toContain("Updated ");
  });
});
