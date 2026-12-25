import { describe, expect, it } from "vitest";
import { duesBefore } from "@/lib/card-bills";
import { alertSummary, dayStrip, upcomingBucket } from "@/lib/important-dates";
import { monthlyBankFlow } from "@/lib/money";
import type { Reminder, Transaction } from "@/lib/types";

const bill = (id: string, date: string, amount?: number, completedAt?: string): Reminder => ({
  id,
  title: id,
  date,
  files: [],
  urls: [],
  notify: true,
  bill: amount === undefined ? {} : { amount },
  completedAt,
  createdAt: "",
  updatedAt: "",
});

describe("upcoming buckets and the month strip", () => {
  it("splits upcoming dates into this week, this month and later", () => {
    expect(upcomingBucket("2026-12-12", "2026-12-05")).toBe("week");
    expect(upcomingBucket("2026-12-31", "2026-12-05")).toBe("month");
    expect(upcomingBucket("2027-01-02", "2026-12-28")).toBe("week");
    expect(upcomingBucket("2027-01-20", "2026-12-28")).toBe("later");
  });

  it("lists thirty days with the kinds due on each", () => {
    const days = dayStrip("2026-12-25", [
      { date: "2027-01-01", kind: "bill" },
      { date: "2027-01-01", kind: "bill" },
      { date: "2027-03-01", kind: "date" },
    ]);
    expect(days).toHaveLength(30);
    expect(days[7]).toEqual({ date: "2027-01-01", count: 2, kinds: ["bill"] });
    expect(days.reduce((sum, day) => sum + day.count, 0)).toBe(2);
  });

  it("adds up unpaid bills due by a date", () => {
    const reminders = [bill("a", "2026-12-20", 100.1), bill("b", "2026-12-31", 200.2), bill("c", "2027-01-01", 5), bill("d", "2026-12-28", 9, "2026-12-24T00:00:00Z"), bill("e", "2026-12-28")];
    expect(duesBefore(reminders, [], "2026-12-31")).toEqual({ count: 2, total: 300.3 });
  });
});

describe("alert summary", () => {
  it("says when the notifications arrive", () => {
    expect(alertSummary([1, 3, 0], undefined)).toBe("You'll be notified 3 days and 1 day before, and on the day, at 9:00 am.");
    expect(alertSummary([7], "18:30")).toBe("You'll be notified 7 days before, at 6:30 pm.");
    expect(alertSummary(undefined, undefined)).toBe("You'll be notified on the day, at 9:00 am.");
  });
});

describe("monthly bank flow", () => {
  it("counts salary received as money in and reports the net", () => {
    const base = { source: "manual" as const, title: "A", at: "2026-12-05T10:00:00.000Z", device: "web" as const, target: { collection: "bankAccounts" as const, id: "b1" } };
    const entries: Transaction[] = [
      { ...base, id: "t1", kind: "salary", direction: "credit", amount: 1000 },
      { ...base, id: "t2", mode: "spent", delta: -250 },
      { ...base, id: "t3", mode: "set", delta: 9999 },
    ];
    expect(monthlyBankFlow(entries, "2026-12-25").at(-1)).toEqual({ month: "2026-12", moneyIn: 1000, moneyOut: 250, net: 750 });
  });
});
