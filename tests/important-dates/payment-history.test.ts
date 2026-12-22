import { describe, expect, it } from "vitest";
import type { Reminder } from "@/lib/types";
import { applyReminderDraft, cardBillStatus, MAX_PAYMENT_HISTORY, recentPayments, reminderDraft, revertCompleted, withCompleted } from "@/lib/important-dates";
import type { CardBill } from "@/lib/card-bills";
import { creditCard } from "../relations/fixtures";

const at = new Date(2026, 11, 9, 10).toISOString();

const bill = (extra: Partial<Reminder> = {}): Reminder => ({
  id: "r1",
  title: "Rent",
  date: "2026-12-10",
  files: [],
  urls: [],
  notify: true,
  bill: { amount: 1200 },
  repeat: { every: "monthly", day: 10 },
  createdAt: at,
  updatedAt: at,
  ...extra,
});

describe("bill payment history", () => {
  it("records the payment when a repeating bill moves on", () => {
    const paid = withCompleted(bill(), at, at);
    expect(paid.date).toBe("2027-01-10");
    expect(paid.history).toEqual([{ paidOn: "2026-12-09", dueOn: "2026-12-10", amount: 1200 }]);
    expect(withCompleted(bill({ bill: {} }), at, at).history).toEqual([{ paidOn: "2026-12-09", dueOn: "2026-12-10" }]);
  });

  it("adds nothing for one-off bills, plain repeating dates, birthdays or edits", () => {
    expect(withCompleted(bill({ repeat: undefined }), at, at)).not.toHaveProperty("history");
    expect(withCompleted(bill({ bill: undefined }), at, at)).not.toHaveProperty("history");
    expect(withCompleted(bill({ birthday: "1990-12-10" }), at, at)).not.toHaveProperty("history");
    expect(withCompleted(bill(), null, at)).not.toHaveProperty("history");
  });

  it("keeps a capped list and shows the newest three first", () => {
    let current = bill();
    for (let index = 0; index < MAX_PAYMENT_HISTORY + 2; index++) current = withCompleted(current, at, at);
    expect(current.history).toHaveLength(MAX_PAYMENT_HISTORY);
    expect(current.history![0].dueOn).toBe("2027-02-10");
    expect(recentPayments(current)).toEqual(current.history!.slice(-3).reverse());
    expect(recentPayments(bill())).toEqual([]);
  });

  it("undoes the date and the entry together and keeps later changes", () => {
    const before = bill();
    const later = { ...withCompleted(before, at, at), note: "Paid by UPI", links: [{ collection: "notes" as const, id: "n1" }] };
    const undone = revertCompleted(later, before, at);
    expect(undone).toMatchObject({ date: "2026-12-10", note: "Paid by UPI", links: [{ collection: "notes", id: "n1" }] });
    expect(undone).not.toHaveProperty("history");
    const older = bill({ history: [{ paidOn: "2026-11-09", dueOn: "2026-11-10" }] });
    expect(revertCompleted(withCompleted(older, at, at), older, at).history).toEqual(older.history);
  });

  it("keeps history and links when the bill is edited, and adds neither to old records", () => {
    const stored = bill({ history: [{ paidOn: "2026-11-09", dueOn: "2026-11-10" }], links: [{ collection: "notes", id: "n1" }] });
    expect(applyReminderDraft(stored, reminderDraft(stored), { id: "x", now: at })).toMatchObject({ history: stored.history, links: stored.links });
    const plain = applyReminderDraft(bill(), reminderDraft(bill()), { id: "x", now: at });
    expect(plain).not.toHaveProperty("history");
    expect(plain).not.toHaveProperty("links");
  });
});

describe("card bill buckets", () => {
  it("places card bills beside reminders by due date", () => {
    const status = (daysLeft: number | undefined, autopay = false) => cardBillStatus({ card: creditCard("c1", undefined, { autopay }), daysLeft } as CardBill);
    expect(status(-1)).toBe("overdue");
    expect(status(-1, true)).toBe("today");
    expect(status(0)).toBe("today");
    expect(status(4)).toBe("upcoming");
    expect(status(undefined)).toBe("upcoming");
  });
});
