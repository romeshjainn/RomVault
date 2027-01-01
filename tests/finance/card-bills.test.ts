import { describe, expect, it } from "vitest";
import { withOutstanding } from "@/lib/balances";
import {
  billUrgency,
  daysLeftLabel,
  getBills,
  getCardBills,
  getExpectedBills,
  getOpenBills,
  markStatementPaid,
  outstandingAfterBill,
  outstandingAfterPayment,
  removeStatement,
  saveStatement,
  summarizeBills,
  withBillingDays,
} from "@/lib/card-bills";
import { availableOf, creditUsage, dueDateAfter, nextStatementDate, utilizationOf, utilizationTone } from "@/lib/credit-cards";
import type { CreditCard } from "@/lib/types";
import { creditCard } from "../relations/fixtures";

const TODAY = "2026-12-10";
const bill = { id: "b1", statementDate: "2026-12-05", dueDate: "2026-12-25", amount: 1200 };
const card = (extra: Partial<CreditCard> = {}) => creditCard("c1", undefined, { outstanding: 5000, balanceUpdatedOn: "2026-12-08", ...extra });
const first = (value: CreditCard, today = TODAY) => getCardBills(value, today)[0];

describe("days left", () => {
  it.each([
    [3, false, "normal", "3 days left"],
    [2, false, "warning", "2 days left"],
    [1, true, "warning", "1 day left"],
    [0, false, "warning", "Due today"],
    [-1, false, "overdue", "1 day overdue"],
    [-1, true, "warning", "Check autopay"],
    [undefined, false, "normal", "No due date"],
  ])("%s days, autopay %s", (daysLeft, autopay, urgency, label) => {
    const value = { card: card({ autopay }), daysLeft };
    expect(billUrgency(value)).toBe(urgency);
    expect(daysLeftLabel(value)).toBe(label);
  });
});

describe("bill status", () => {
  it("uses the statement amount, never the outstanding", () => {
    expect(first(card({ statements: [bill] }))).toMatchObject({ amount: 1200, dueDate: "2026-12-25", tone: "upcoming", label: "Due 25 Dec, in 15 days", detail: "Bill generated 5 Dec" });
    expect(first(card()).amount).toBeUndefined();
  });

  it("moves from upcoming to due soon, due today and overdue", () => {
    const owned = card({ statements: [bill] });
    expect(first(owned, "2026-12-20")).toMatchObject({ tone: "soon", label: "Due 25 Dec, in 5 days" });
    expect(first(owned, "2026-12-24")).toMatchObject({ tone: "urgent", label: "Due 25 Dec, tomorrow" });
    expect(first(owned, "2026-12-25")).toMatchObject({ tone: "urgent", label: "Due 25 Dec, today" });
    expect(first(owned, "2026-12-26")).toMatchObject({ tone: "overdue", label: "Overdue by 1 day, was due 25 Dec" });
  });

  it("treats autopay calmly until the date passes", () => {
    const owned = card({ statements: [bill], autopay: true });
    expect(first(owned)).toMatchObject({ tone: "autopay", label: "Autopay 25 Dec, in 15 days" });
    expect(first(owned, "2026-12-27")).toMatchObject({ tone: "soon", label: "Autopay ran on 25 Dec. Did it go through?" });
    expect(first(owned, "2026-12-28").tone).toBe("soon");
    expect(first(owned, "2026-12-29").tone).toBe("urgent");
  });

  it("never calls a bill due or overdue before it is added", () => {
    for (const day of [TODAY, "2026-12-21", "2026-12-30"]) {
      const expected = first(card(), day);
      expect(expected).toMatchObject({ tone: "expected", statementDate: "2026-12-05", label: "Bill expected 5 Dec", detail: "Add it when it arrives" });
      expect(expected.dueDate).toBeUndefined();
      expect(expected.daysLeft).toBeUndefined();
      expect(getOpenBills([card()], day)).toEqual([]);
      expect(getExpectedBills([card()], day)).toHaveLength(1);
      expect(summarizeBills([expected])).toEqual({ due: 0, overdue: 0, dueSoon: 0, missingAmount: 0, attention: 0 });
    }
    expect(first(card({ dueDay: undefined })).tone).toBe("expected");
  });

  it("shows paid, nothing to pay and missing dates", () => {
    expect(first(card({ statements: [{ ...bill, paidOn: "2026-12-09" }] }))).toMatchObject({ tone: "paid", label: "Paid 9 Dec", detail: "Next bill 5 Jan" });
    expect(first(card({ statements: [{ ...bill, amount: 0 }] }))).toMatchObject({ tone: "paid", label: "Nothing to pay" });
    expect(first(card({ outstanding: 0 }))).toMatchObject({ tone: "paid", label: "Nothing to pay" });
    expect(first(card({ statementDay: undefined, dueDay: undefined }))).toMatchObject({ tone: "idle", label: "Bill dates not added" });
  });

  it("keeps an unpaid bill beside the next cycle instead of replacing it", () => {
    const bills = getCardBills(card({ statements: [bill] }), "2027-01-06");
    expect(bills).toMatchObject([
      { tone: "overdue", amount: 1200, dueDate: "2026-12-25" },
      { tone: "expected", statementDate: "2027-01-05" },
    ]);
  });

  it("asks for the new bill even when the last one was paid and the balance is stale", () => {
    const owned = card({ outstanding: 0, balanceUpdatedOn: "2026-12-20", statements: [{ ...bill, paidOn: "2026-12-20" }] });
    expect(first(owned, "2027-01-06")).toMatchObject({ tone: "expected", statementDate: "2027-01-05" });
    expect(first({ ...owned, balanceUpdatedOn: "2027-01-06" }, "2027-01-06").tone).toBe("paid");
  });

  it("accepts a statement that arrives a few days off its usual day", () => {
    expect(getCardBills(card({ statements: [{ ...bill, statementDate: "2026-12-03" }] }), TODAY)).toHaveLength(1);
  });

  it("flags a carried bill without counting it twice", () => {
    const bills = getCardBills(card({ statements: [bill, { id: "b0", statementDate: "2026-11-05", dueDate: "2026-11-25", amount: 300 }] }), TODAY);
    expect(bills).toMatchObject([{ amount: 1200, carried: { id: "b0" } }]);
    expect(summarizeBills(bills).due).toBe(1200);
  });

  it("puts bills that need attention first and totals only statement amounts", () => {
    const bills = getBills(
      [
        card({ id: "paid", statements: [{ ...bill, paidOn: "2026-12-09" }] }),
        card({ id: "later", statements: [bill] }),
        card({ id: "late", statements: [{ ...bill, statementDate: "2026-11-30", dueDate: "2026-12-08", amount: 0.3 }] }),
        card({ id: "soon", statements: [{ ...bill, dueDate: "2026-12-12", amount: 0.1 }] }),
      ],
      TODAY
    );
    expect(bills.map((entry) => entry.card.id)).toEqual(["late", "soon", "later", "paid"]);
    expect(summarizeBills(bills)).toEqual({ due: 1200.4, overdue: 1, dueSoon: 1, missingAmount: 0, attention: 2 });
  });
});

describe("changing bills", () => {
  it("adds a separate statement per cycle and edits the same cycle in place", () => {
    const input = { statementDate: "2026-12-05", dueDate: "2026-12-25", amount: 900, paid: false };
    const added = saveStatement(card({ statements: [{ ...bill, id: "b0", statementDate: "2026-11-05", dueDate: "2026-11-25" }] }), input);
    expect(added.statements).toHaveLength(2);
    const edited = saveStatement(added, { ...input, statementDate: "2026-12-06", amount: 950 });
    expect(edited.statements).toHaveLength(2);
    expect(edited.statements![0]).toMatchObject({ id: added.statements![0].id, amount: 950 });
    expect(removeStatement(edited, edited.statements![0].id).statements).toHaveLength(1);
  });

  it("fills missing billing days from the first bill", () => {
    const saved = saveStatement(card({ statementDay: undefined, dueDay: undefined }), { statementDate: "2026-12-07", dueDate: "2026-12-27", amount: 1, paid: false });
    expect(saved).toMatchObject({ statementDay: 7, dueDay: 27 });
  });

  it("marks a bill paid and reduces the outstanding once", () => {
    const owned = card({ statements: [bill] });
    const paid = withOutstanding(markStatementPaid(owned, "b1", TODAY), outstandingAfterPayment(owned, 1200));
    expect(paid).toMatchObject({ outstanding: 3800, statements: [{ paidOn: TODAY }] });
  });

  it("never turns a bill payment into a surplus, and a surplus clears the minimum due", () => {
    expect(outstandingAfterPayment(card({ outstanding: 200 }), 1200)).toBe(200);
    const owned = card({ outstanding: 400, minimumDue: 200, statements: [bill] });
    expect(withOutstanding(owned, -300, TODAY)).toMatchObject({ outstanding: -300, minimumDue: 0, statements: [{ paidOn: TODAY }] });
    expect(withOutstanding(card({ outstanding: 400, minimumDue: 200 }), 100, TODAY).minimumDue).toBe(100);
  });

  it("settles open bills when the outstanding is set to zero", () => {
    expect(withOutstanding(card({ statements: [bill] }), 0, TODAY).statements).toMatchObject([{ paidOn: TODAY }]);
    expect(withOutstanding(card({ statements: [bill] }), 10, TODAY).statements![0].paidOn).toBeUndefined();
  });

  it("raises only a stale outstanding to the bill amount", () => {
    expect(outstandingAfterBill(card({ outstanding: 0, balanceUpdatedOn: undefined }), 1200, "2026-12-05")).toBe(1200);
    expect(outstandingAfterBill(card({ outstanding: 300 }), 1200, "2026-12-05")).toBe(300);
  });

  it("moves an open bill when the due day changes, unless its date was set by hand", () => {
    const owned = card({ statements: [bill] });
    expect(withBillingDays(owned, { ...owned, dueDay: 20 }).statements![0].dueDate).toBe("2026-12-20");
    const custom = card({ statements: [{ ...bill, dueDate: "2026-12-28" }] });
    expect(withBillingDays(custom, { ...custom, dueDay: 20 }).statements![0].dueDate).toBe("2026-12-28");
  });
});

describe("cycle dates", () => {
  it("clamps short months and rolls the due date over", () => {
    expect(dueDateAfter("2027-01-31", 31)).toBe("2027-02-28");
    expect(dueDateAfter("2026-12-20", 8)).toBe("2027-01-08");
    expect(nextStatementDate(31, "2027-01-31")).toBe("2027-02-28");
    expect(nextStatementDate(5, "2026-12-05")).toBe("2027-01-05");
  });
});

describe("credit utilization", () => {
  it("is total used over total limit and leaves out cards without a limit", () => {
    const usage = creditUsage([card({ creditLimit: 1000, outstanding: 250 }), card({ creditLimit: 3000, outstanding: 750 }), card({ creditLimit: 0, outstanding: 900 })]);
    expect(usage).toEqual({ limit: 4000, used: 1000, available: 3000, percent: 25, uncounted: 1 });
    expect(creditUsage([]).percent).toBe(0);
  });

  it("counts a surplus as nothing used and adds it to what is available", () => {
    const surplus = card({ creditLimit: 1000, outstanding: -200 });
    expect(utilizationOf(surplus)).toBe(0);
    expect(availableOf(surplus)).toBe(1200);
    expect(availableOf({ ...surplus, availableCredit: 5000 })).toBe(1200);
    expect(availableOf({ ...surplus, availableCredit: 1100 })).toBe(1100);
    expect(availableOf(card({ creditLimit: 1000, outstanding: 0, availableCredit: 5000 }))).toBe(1000);
    expect(creditUsage([surplus, card({ creditLimit: 3000, outstanding: 750 })])).toEqual({ limit: 4000, used: 750, available: 3450, percent: 18.75, uncounted: 0 });
  });

  it("warns from 30% and again from 60%", () => {
    expect([29, 30, 59, 60].map(utilizationTone)).toEqual(["low", "medium", "medium", "high"]);
  });
});
