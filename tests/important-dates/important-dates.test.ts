import { describe, expect, it } from "vitest";
import { FileText } from "lucide-react";
import type { Reminder } from "@/lib/types";
import type { ExpiringItem } from "@/lib/selectors";
import { diffNotifications, type PendingNotification } from "@/lib/reminders/diff";
import {
  applyReminderDraft,
  expiringInFilter,
  groupReminders,
  MAX_SCHEDULED_REMINDERS,
  matchesReminder,
  planReminderNotifications,
  REMINDER_SOURCE,
  reminderDistance,
  reminderDueAt,
  reminderStatus,
  validateReminder,
  withCompleted,
} from "@/lib/important-dates";

const now = new Date(2026, 11, 1, 12, 0);

function reminder(id: string, patch: Partial<Reminder> = {}): Reminder {
  return { id, title: id, date: "2026-12-05", files: [], urls: [], notify: true, createdAt: "2026-11-01", updatedAt: "2026-11-01", ...patch };
}

function diff(reminders: Reminder[], pending: PendingNotification[] = [], at = now) {
  return diffNotifications({ source: REMINDER_SOURCE, ...planReminderNotifications(reminders, at), pending, now: at.getTime() });
}

const pendingFor = (reminders: Reminder[], at = now): PendingNotification[] => diff(reminders, [], at).schedule.map(({ id, extra }) => ({ id, extra }));

describe("search", () => {
  it("finds recharges by provider or number and bills by amount", () => {
    const recharge = reminder("r", { recharge: { provider: "Jio", number: "98765 43210", validUntil: "2026-12-05" } });
    expect(matchesReminder(recharge, "jio")).toBe(true);
    expect(matchesReminder(recharge, "9876543")).toBe(true);
    expect(matchesReminder(recharge, "11111")).toBe(false);
    const bill = reminder("b", { bill: { amount: 1499.5 } });
    expect(matchesReminder(bill, "₹1,499")).toBe(true);
    expect(matchesReminder(bill, "1499.5")).toBe(true);
    expect(matchesReminder(bill, "2499")).toBe(false);
  });
});

describe("status", () => {
  it("separates overdue, today, upcoming and completed", () => {
    expect(reminderStatus(reminder("a", { date: "2026-11-30" }), now)).toBe("overdue");
    expect(reminderStatus(reminder("b", { date: "2026-12-01" }), now)).toBe("today");
    expect(reminderStatus(reminder("c", { date: "2026-12-01", time: "11:59" }), now)).toBe("overdue");
    expect(reminderStatus(reminder("d", { date: "2026-12-01", time: "12:01" }), now)).toBe("today");
    expect(reminderStatus(reminder("e", { date: "2026-12-02" }), now)).toBe("upcoming");
    expect(reminderStatus(reminder("f", { date: "2026-11-01", completedAt: "2026-11-02" }), now)).toBe("completed");
  });

  it("sorts by date and time", () => {
    const groups = groupReminders([reminder("late", { date: "2026-12-09" }), reminder("pm", { time: "18:00" }), reminder("am", { time: "08:00" })], now);
    expect(groups.upcoming.map((item) => item.id)).toEqual(["am", "pm", "late"]);
  });

  it("describes the distance across month boundaries", () => {
    expect(reminderDistance({ date: "2026-12-02" }, now)).toBe("Tomorrow");
    expect(reminderDistance({ date: "2026-11-30" }, now)).toBe("1 day overdue");
    expect(reminderDistance({ date: "2027-01-01" }, now)).toBe("In 31 days");
  });

  it("uses 9 am local time when no time is set", () => {
    expect(reminderDueAt({ date: "2026-12-05" })).toEqual(new Date(2026, 11, 5, 9, 0));
  });
});

describe("drafts", () => {
  const draft = { title: " Renew ", date: "2026-12-05", time: "", note: " ", files: [], urls: [], notify: true };

  it("requires only a title and a valid date", () => {
    expect(Object.values(validateReminder(draft)).some(Boolean)).toBe(false);
    expect(validateReminder({ ...draft, title: " ", date: "" })).toMatchObject({ title: expect.any(String), date: expect.any(String) });
    expect(validateReminder({ ...draft, date: "2026-02-30" }).date).toBeTruthy();
    expect(validateReminder({ ...draft, time: "25:00" }).time).toBeTruthy();
  });

  it("trims text, drops blanks and keeps completion when editing", () => {
    const created = applyReminderDraft(undefined, draft, { id: "x", now: "n" });
    expect(created).toEqual({ id: "x", title: "Renew", date: "2026-12-05", files: [], urls: [], notify: true, createdAt: "n", updatedAt: "n" });
    expect(applyReminderDraft(reminder("x", { completedAt: "c" }), draft, { id: "y", now: "n" })).toMatchObject({ id: "x", completedAt: "c" });
  });

  it("clears completion without leaving an empty key", () => {
    expect(withCompleted(reminder("x", { completedAt: "c" }), null, "n")).not.toHaveProperty("completedAt");
  });

  it("searches title, note, links and file names", () => {
    const item = reminder("x", { title: "Insurance", note: "Policy 42", urls: ["https://www.acko.com/a"] });
    for (const query of ["insur", "policy", "acko", "05-12"]) expect(matchesReminder(item, query)).toBe(true);
    expect(matchesReminder(item, "passport")).toBe(false);
  });
});

describe("notifications", () => {
  it("schedules only future, enabled, open reminders and leaves the note out", () => {
    const plan = planReminderNotifications(
      [
        reminder("ok", { note: "secret" }),
        reminder("off", { notify: false }),
        reminder("done", { completedAt: "c" }),
        reminder("past", { date: "2026-11-01" }),
        reminder("passed-today", { date: "2026-12-01" }),
      ],
      now
    );
    expect(plan.planned.map((entry) => entry.path)).toEqual(["/notes/dates?id=ok"]);
    expect(JSON.stringify(plan.planned)).not.toContain("secret");
  });

  it("does not schedule the same reminder twice", () => {
    const items = [reminder("a"), reminder("b")];
    expect(diff(items, pendingFor(items))).toEqual({ schedule: [], cancel: [], clear: [] });
  });

  it("replaces the old notification when the date or time changes", () => {
    const pending = pendingFor([reminder("a")]);
    const result = diff([reminder("a", { time: "18:00" })], pending);
    expect(result.cancel).toEqual([pending[0].id]);
    expect(result.schedule.map((entry) => entry.extra.at)).toEqual([new Date(2026, 11, 5, 18, 0).getTime()]);
  });

  it("updates the text in place when only the title changes", () => {
    const pending = pendingFor([reminder("a")]);
    const result = diff([reminder("a", { title: "New" })], pending);
    expect(result.cancel).toEqual([]);
    expect(result.schedule).toMatchObject([{ id: pending[0].id, title: "New" }]);
  });

  it("cancels when deleted, completed or turned off, and restores on undo", () => {
    const pending = pendingFor([reminder("a")]);
    for (const items of [[], [reminder("a", { completedAt: "c" })], [reminder("a", { notify: false })]]) {
      expect(diff(items, pending)).toMatchObject({ cancel: [pending[0].id], schedule: [] });
    }
    expect(diff([reminder("a")], []).schedule).toHaveLength(1);
  });

  it("keeps a shown notification until it is completed, and clears it when rescheduled", () => {
    const later = new Date(2026, 11, 5, 10, 0);
    const pending = pendingFor([reminder("a")]);
    expect(diff([reminder("a")], pending, later)).toEqual({ schedule: [], cancel: [], clear: [] });
    expect(diff([reminder("a", { completedAt: "c" })], pending, later).clear).toEqual([pending[0].id]);
    const moved = diff([reminder("a", { date: "2026-12-08" })], pending, later);
    expect(moved.clear).toEqual([pending[0].id]);
    expect(moved.schedule).toHaveLength(1);
  });

  it("never touches another feature's notifications", () => {
    const foreign = [{ id: 7, extra: { source: "card-bill", key: "k", group: "g", path: "/", at: now.getTime() + 1, sig: "s" } }, { id: 8 }];
    expect(diff([], foreign)).toEqual({ schedule: [], cancel: [], clear: [] });
  });

  it("says when it is due in dd-mm-yyyy", () => {
    expect(planReminderNotifications([reminder("a", { time: "18:30" })], now).planned[0].body).toBe("Due 05-12-2026, 6:30 pm");
  });

  it("caps scheduling at the nearest reminders", () => {
    const many = Array.from({ length: MAX_SCHEDULED_REMINDERS + 5 }, (_, index) => reminder(`r${index}`, { date: `${2027 + index}-01-01`.slice(-10) }));
    const { planned } = planReminderNotifications([...many].reverse(), now);
    expect(planned).toHaveLength(MAX_SCHEDULED_REMINDERS);
    expect(planned[0].group.startsWith("r0:")).toBe(true);
  });
});

describe("expiring items in Bills & dates", () => {
  const item = (id: string, title: string, tone: ExpiringItem["status"]["tone"]): ExpiringItem => ({
    id,
    title,
    subtitle: "Document",
    date: "2026-12-10",
    status: { tone, days: tone === "expired" ? -2 : 9, label: tone },
    href: `/documents?id=${id}`,
    icon: FileText,
  });
  const items = [item("passport", "Passport", "upcoming"), item("puc", "Car PUC", "expired")];

  it("shows them with all and due-soon filters, only expired ones under overdue, none for bills or birthdays", () => {
    expect(expiringInFilter(items, "all", "").map((entry) => entry.id)).toEqual(["passport", "puc"]);
    expect(expiringInFilter(items, "soon", "")).toHaveLength(2);
    expect(expiringInFilter(items, "overdue", "").map((entry) => entry.id)).toEqual(["puc"]);
    expect(expiringInFilter(items, "bills", "")).toEqual([]);
    expect(expiringInFilter(items, "birthdays", "")).toEqual([]);
  });

  it("matches the search on title and subtitle", () => {
    expect(expiringInFilter(items, "all", "  pass ").map((entry) => entry.id)).toEqual(["passport"]);
    expect(expiringInFilter(items, "all", "document")).toHaveLength(2);
    expect(expiringInFilter(items, "all", "insurance")).toEqual([]);
  });
});
