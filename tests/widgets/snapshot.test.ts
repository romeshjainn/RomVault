import { describe, expect, it } from "vitest";
import { ALL_ITEMS, buildWidgetSnapshot, type WidgetSource } from "@/lib/widgets/snapshot";
import { account, creditCard } from "../relations/fixtures";

const ACCOUNT_NUMBER = "50100123456789";
const source = (extra: Partial<WidgetSource> = {}): WidgetSource => ({
  bankAccounts: [
    account("a1", { nickname: "Salary", accountNumber: ACCOUNT_NUMBER, balance: 98765, customerId: "CUST777", balanceUpdatedOn: "2026-12-09" }),
    account("a2", { nickname: "Savings", accountNumber: "60200987654321", balance: 43210 }),
  ],
  creditCards: [
    creditCard("c1", undefined, {
      outstanding: 5432,
      cvv: "917",
      statements: [{ id: "s", statementDate: "2026-12-05", dueDate: "2026-12-25", amount: 4321 }],
    }),
  ],
  today: "2026-12-10",
  ...extra,
});
const selected = ["a1", "c1"];

const amounts = (value: unknown) => /amount|₹|98765|98,765|4321|4,321|5432|5,432/.test(JSON.stringify(value).replace("··4321", "").replace('"last4":"4321"', ""));

describe("buildWidgetSnapshot", () => {
  it("leaves amounts out unless they are allowed", () => {
    const snapshot = buildWidgetSnapshot(source(), { showAmounts: false, selected });
    expect(amounts(snapshot)).toBe(false);
    expect(snapshot.cards[0]).toMatchObject({ state: "due", dueOn: "2026-12-25" });
  });

  it("includes amounts only for items that are in a widget", () => {
    const snapshot = buildWidgetSnapshot(source(), { showAmounts: true, selected });
    expect(snapshot.accounts[0].amount).toContain("98,765");
    expect(snapshot.accounts[1]).not.toHaveProperty("amount");
    expect(snapshot.cards[0].amount).toContain("4,321");
  });

  it("sends every balance, used amount and limit only when all items are in a widget", () => {
    const one = buildWidgetSnapshot(source(), { showAmounts: true, selected }).cards[0];
    expect(one).not.toHaveProperty("used");
    expect(one).not.toHaveProperty("limit");
    expect(one).not.toHaveProperty("percent");
    expect(buildWidgetSnapshot(source(), { showAmounts: true, selected })).not.toHaveProperty("total");
    expect(buildWidgetSnapshot(source(), { showAmounts: true, selected })).not.toHaveProperty("cardTotal");
    const all = buildWidgetSnapshot(source(), { showAmounts: true, selected: [ALL_ITEMS] });
    expect(all.accounts.map((item) => item.amount)).toEqual(["₹98,765", "₹43,210"]);
    expect(all.cards[0]).toMatchObject({ state: "due", dueOn: "2026-12-25", used: "₹5,432", percent: expect.stringMatching(/^\d+$/) });
    expect(all).toMatchObject({ total: "₹1,41,975", cardTotal: "₹5,432" });
    expect(all.cards[0].limit).toContain("₹");
    expect(amounts(buildWidgetSnapshot(source(), { showAmounts: false, selected: [ALL_ITEMS] }))).toBe(false);
  });

  it("gives no due date until a bill is added", () => {
    const waiting = creditCard("c1", undefined, { outstanding: 5432, statementDay: 5, dueDay: 25, statements: undefined });
    const [card] = buildWidgetSnapshot(source({ creditCards: [waiting] }), { showAmounts: false, selected }).cards;
    expect(card.state).toBe("owed");
    expect(card).not.toHaveProperty("dueOn");
  });

  it("carries the last 4 digits and never a full number or other details", () => {
    const named = source({ bankAccounts: [account("a1", { nickname: `Main ${ACCOUNT_NUMBER}`, accountNumber: ACCOUNT_NUMBER })] });
    const snapshot = buildWidgetSnapshot(named, { showAmounts: true, selected });
    const text = JSON.stringify(snapshot);
    expect(snapshot.accounts[0]).toMatchObject({ label: "Main ··6789", last4: "6789" });
    expect(snapshot.cards[0].last4).toBe("0004");
    for (const secret of [ACCOUNT_NUMBER, "5500000000000004", "917", "CUST777", "Test Holder"]) expect(text).not.toContain(secret);
  });

  it("says when a card has nothing to pay", () => {
    const paid = creditCard("c1", undefined, {
      statements: [{ id: "s", statementDate: "2026-11-05", dueDate: "2026-11-25", amount: 900, paidOn: "2026-11-20" }],
      balanceUpdatedOn: "2026-12-06",
    });
    const [card] = buildWidgetSnapshot(source({ creditCards: [paid] }), { showAmounts: true, selected }).cards;
    expect(card).toMatchObject({ state: "clear", dueOn: "2026-11-25" });
    expect(card).not.toHaveProperty("amount");
  });
});
