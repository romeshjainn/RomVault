import { describe, expect, it } from "vitest";
import { isAutopayCheck, saveStatement, suggestedBillAccount } from "@/lib/card-bills";
import { activeTransactions } from "@/lib/finance/history";
import { planPayCardBill, planUndo, type CardBillInput } from "@/lib/finance/plan";
import { likelyBillPayment, pfSummary } from "@/lib/finance/selectors";
import type { Transaction } from "@/lib/types";
import { account, creditCard } from "../relations/fixtures";
import { at, DAY, known, spend, T, world, type State } from "./sms-world";

const bill = { id: "b1", statementDate: "2026-11-20", dueDate: "2026-12-10", amount: 1200.1 };
const card = (extra = {}) => creditCard("c1", undefined, { outstanding: 5000.3, balanceUpdatedOn: known, statements: [bill], ...extra });
const pay = (extra: Partial<CardBillInput> = {}, context = at("10:00")) => (state: State) =>
  planPayCardBill(state, { cardId: "c1", statementId: "b1", accountId: "a1", on: DAY, ...extra }, context);
const setup = (extra: Partial<State> = {}) => world({ creditCards: [card()], ...extra });
const cardOf = (value: ReturnType<typeof world>) => value.state().creditCards[0];
const undo = (value: ReturnType<typeof world>, receipt: Parameters<typeof planUndo>[1], context = at("10:05")) => value.apply(planUndo(value.state(), receipt, context));

describe("planPayCardBill", () => {
  it("lowers the card and the bank once, to the paisa, and records who paid", () => {
    const value = setup();
    value.post(pay());
    expect(value.balance()).toBe(8799.9);
    expect(value.balance("a2")).toBe(10000);
    expect(cardOf(value)).toMatchObject({ outstanding: 3800.2, balanceUpdatedOn: known, statements: [{ id: "b1", paidOn: DAY, paidFromAccountId: "a1" }] });
    expect(value.state().transactions.map(({ target, delta, mode }) => [target.collection, delta, mode])).toEqual(
      expect.arrayContaining([["bankAccounts", -1200.1, undefined], ["creditCards", -1200.1, "paid"]])
    );
  });

  it("never posts twice, even from another account", () => {
    const value = setup();
    value.post(pay());
    const before = value.state();
    expect(value.post(pay())).toMatchObject({ duplicate: true, saves: [] });
    expect(value.post(pay({ accountId: "a2" }))).toMatchObject({ duplicate: true, saves: [] });
    expect(value.state()).toEqual(before);
  });

  it("doesn't debit again after the bill is reopened by hand", () => {
    const value = setup();
    value.post(pay());
    value.apply([{ key: "creditCards", item: saveStatement(cardOf(value), { ...bill, paid: false }, "b1") }]);
    value.post(pay({ accountId: "a2" }, at("11:00")));
    expect([value.balance(), value.balance("a2"), value.outstanding()]).toEqual([8799.9, 10000, 3800.2]);
    expect(cardOf(value).statements![0].paidOn).toBe(DAY);
  });

  it("undoes the card, the bill and the bank together, then can be paid again", () => {
    const value = setup();
    const start = value.state();
    const { receipt } = value.post(pay());
    undo(value, receipt);
    expect(value.state().bankAccounts).toEqual(start.bankAccounts);
    expect(cardOf(value)).toEqual(start.creditCards[0]);
    expect(activeTransactions(value.state().transactions)).toEqual([]);
    expect(planUndo(value.state(), receipt, at("10:06")).filter(({ key }) => key !== "creditCards")).toEqual([]);

    value.post(pay({ accountId: "a2" }, at("10:10")));
    expect([value.balance(), value.balance("a2"), value.outstanding()]).toEqual([10000, 8799.9, 3800.2]);
  });

  it("undo takes back only its own amount when balances moved since", () => {
    const value = setup();
    const { receipt } = value.post(pay());
    value.apply([
      { key: "creditCards", item: { ...cardOf(value), outstanding: 4000.2 } },
      { key: "bankAccounts", item: { ...value.state().bankAccounts[0], balance: 8000 } },
    ]);
    undo(value, receipt);
    expect([value.balance(), value.outstanding()]).toEqual([9200.1, 5200.3]);
    expect(cardOf(value).statements![0].paidOn).toBeUndefined();
  });

  it("changes nothing when it can't be posted", () => {
    const poor = setup({ bankAccounts: [account("a1", { balance: 100, balanceUpdatedOn: known })] });
    expect(pay()(poor.state())).toMatchObject({ ok: false, reason: expect.stringContaining("enough balance") });
    expect(pay({ on: "2026-12-02" })(poor.state())).toMatchObject({ ok: false });
    expect(pay({ on: "2026-11-19" })(poor.state())).toMatchObject({ ok: false });
    expect(pay({ accountId: "gone" })(poor.state())).toMatchObject({ ok: false });
  });
});

describe("bill payments and bank messages", () => {
  const whole = () => setup({ creditCards: [card({ statements: [{ ...bill, amount: 1200 }] })] });

  it("asks about a message that came first and links it without a second debit", async () => {
    const value = whole();
    value.inbox.push(spend(1200, T("09:00")));
    await value.sync(T("09:05"));
    expect(value.balance()).toBe(8800);
    const asked = pay()(value.state());
    expect(asked).toMatchObject({ ok: false, match: { amount: 1200 } });
    const match = !asked.ok ? asked.match! : undefined;
    const { receipt } = value.post(pay({ sameAs: [match!.id] }));
    expect(value.balance()).toBe(8800);
    expect(cardOf(value).statements![0]).toMatchObject({ paidOn: DAY, paidFromAccountId: "a1" });
    await value.sync(T("10:10"));
    expect(value.balance()).toBe(8800);
    undo(value, receipt);
    expect(value.balance()).toBe(8800);
    expect(value.smsRows()).toBe(1);
    expect(cardOf(value)).toMatchObject({ outstanding: 5000.3, statements: [{ id: "b1", amount: 1200 }] });
    expect(cardOf(value).statements![0].paidOn).toBeUndefined();
  });

  it("asks about a message that comes later and counts the payment once", async () => {
    const value = whole();
    value.post(pay());
    value.inbox.push(spend(1200, T("10:02")));
    await value.sync(T("10:05"));
    expect(value.ask()).toMatchObject({ kind: "payment" });
    value.answer(true);
    await value.sync(T("10:06"));
    expect(value.balance()).toBe(8800);
    expect(value.questions()).toBe(0);
  });
});

describe("bill helpers", () => {
  const accounts = [account("a1", { balance: 10 }), account("a2", { balance: 10 }), account("a3")];

  it("suggests autopay, then the card's last account, then any card's", () => {
    const used = (id: string, accountId: string) => creditCard(id, undefined, { statements: [{ ...bill, paidOn: DAY, paidFromAccountId: accountId }] });
    expect(suggestedBillAccount(card({ autopay: true, autopayAccountId: "a2" }), [], accounts)).toBe("a2");
    expect(suggestedBillAccount(used("c1", "a1"), [used("c2", "a2")], accounts)).toBe("a1");
    expect(suggestedBillAccount(card(), [used("c2", "a2")], accounts)).toBe("a2");
    expect(suggestedBillAccount(card({ autopay: true, autopayAccountId: "a3" }), [], accounts)).toBeUndefined();
  });

  it("keeps the paying account when a paid bill is edited", () => {
    const paid = card({ statements: [{ ...bill, paidOn: DAY, paidFromAccountId: "a1" }] });
    expect(saveStatement(paid, { ...bill, amount: 1300, paid: true }, "b1").statements![0]).toMatchObject({ paidOn: DAY, paidFromAccountId: "a1" });
  });

  it("finds the bank message of an earlier payment", () => {
    const row = (id: string, day: string, amount = 1200.1): Transaction => ({
      id, source: "sms", target: { collection: "bankAccounts", id: "a1" }, title: "Salary", at: `${day}T06:00:00.000Z`, device: "android", direction: "debit", amount,
    });
    const query = { accountIds: ["a1"], amount: 1200.1, since: "2026-11-20", today: "2026-12-12" };
    expect(likelyBillPayment({ transactions: [row("old", "2026-11-10"), row("hit", "2026-12-05"), row("other", "2026-12-06", 5)] }, query)?.id).toBe("hit");
  });

  it("clears the autopay question once the bill is paid", () => {
    const value = setup({ creditCards: [card({ autopay: true, autopayAccountId: "a1" })] });
    const asks = () => isAutopayCheck({ card: cardOf(value), statement: cardOf(value).statements![0], daysLeft: -2 });
    expect(asks()).toBe(true);
    value.post(pay());
    expect(asks()).toBe(false);
  });
});

describe("PF summary", () => {
  it("reports what contributions don't explain, to the paisa", () => {
    const pf = { id: "pf1", kind: "pf" as const, name: "EPF", amount: 1000.3 };
    const entry: Transaction = {
      id: "t", source: "manual", target: { collection: "holdings", id: "pf1" }, title: "EPF", at: known, device: "web", kind: "pf-contribution", pf: { employee: 400.1, employer: 200.1 },
    };
    expect(pfSummary({ holdings: [pf], transactions: [entry] }, "pf1").other).toBe(400.1);
    expect(pfSummary({ holdings: [{ ...pf, amount: 600.2 }], transactions: [entry] }, "pf1").other).toBe(0);
  });
});
