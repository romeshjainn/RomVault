import type { Debt, Reminder, ReminderRepeat } from "@/lib/types";
import { daysUntil, expiryTextClass, expiryTone, formatDate, formatInr, formatShortDate, formatTime, localDateIso, plural, relativeDay } from "@/lib/format";
import { isIsoDate, isYearlessDate, validateBirthday, validateDate } from "@/lib/validation/date";
import { moneyToInput, parseMoney, validateMoney } from "@/lib/validation/money";
import { validateNotes, validateTitle } from "@/lib/validation/text";
import { domainOf } from "@/lib/notes";
import type { ReminderPlan } from "@/lib/reminders/plan";
import type { ExpiringItem } from "@/lib/selectors";
import { billUrgency, type CardBill } from "@/lib/card-bills";

export const IMPORTANT_DATES_HREF = "/notes/dates";
export const DEFAULT_REMINDER_TIME = "09:00";
export const REMINDER_SOURCE = "important-date";
export const MAX_REMINDER_LINKS = 10;
export const MAX_SCHEDULED_REMINDERS = 200;
export const MAX_PAYMENT_HISTORY = 24;

export const BILL_AMOUNT_MAX = 100_000_000;
export const ALERT_OPTIONS = [7, 3, 1, 0] as const;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export type ReminderStatus = "overdue" | "today" | "upcoming" | "completed";

export const reminderStatuses: Record<ReminderStatus, string> = {
  overdue: "Overdue",
  today: "Today",
  upcoming: "Upcoming",
  completed: "Completed",
};

export const reminderStatusIds = Object.keys(reminderStatuses) as ReminderStatus[];

export const DUE_SOON_FILTER_DAYS = 14;

export type ReminderFilter = "all" | "soon" | "overdue" | "bills" | "birthdays";

export const reminderFilters: Record<ReminderFilter, string> = {
  all: "All",
  soon: "Due soon",
  overdue: "Overdue",
  bills: "Bills",
  birthdays: "Birthdays",
};

export function inReminderFilter(reminder: Reminder, filter: ReminderFilter, now: Date) {
  if (filter === "bills") return Boolean(reminder.bill);
  if (filter === "birthdays") return Boolean(reminder.birthday);
  if (filter === "all") return true;
  const status = reminderStatus(reminder, now);
  if (filter === "overdue") return status === "overdue";
  if (status !== "today" && status !== "upcoming") return false;
  return daysUntil(reminderDate(reminder, now), localDateIso(now)) <= DUE_SOON_FILTER_DAYS;
}

export function expiringInFilter(items: ExpiringItem[], filter: ReminderFilter, query: string) {
  if (filter === "bills" || filter === "birthdays") return [];
  const needle = query.trim().toLowerCase();
  return items.filter(
    (item) =>
      (filter !== "overdue" || item.status.tone === "expired") &&
      (!needle || `${item.title} ${item.subtitle}`.toLowerCase().includes(needle))
  );
}

export function cardBillsInFilter(bills: CardBill[], filter: ReminderFilter, query: string) {
  if (filter === "birthdays") return [];
  const needle = query.trim().toLowerCase();
  return bills.filter((bill) => {
    const { daysLeft, card } = bill;
    if (filter === "overdue" && billUrgency(bill) !== "overdue") return false;
    if (filter === "soon" && (daysLeft === undefined || daysLeft < 0 || daysLeft > DUE_SOON_FILTER_DAYS)) return false;
    return !needle || `${card.nickname} ${card.bankName} ${card.number.slice(-4)}`.toLowerCase().includes(needle);
  });
}

export function upcomingReminders(reminders: Reminder[], now: Date, days: number) {
  const { overdue, today, upcoming } = groupReminders(reminders, now);
  return [...overdue, ...today, ...upcoming.filter((reminder) => daysUntil(reminderDate(reminder, now), localDateIso(now)) <= days)];
}

export const reminderToneClass: Record<ReminderStatus, string> = {
  overdue: "text-destructive",
  today: "text-urgent",
  upcoming: "text-muted-foreground",
  completed: "text-muted-foreground",
};

export function cardBillStatus(bill: CardBill): Exclude<ReminderStatus, "completed"> {
  if (billUrgency(bill) === "overdue") return "overdue";
  return bill.daysLeft !== undefined && bill.daysLeft <= 0 ? "today" : "upcoming";
}

export type ReminderGroups = Record<ReminderStatus, Reminder[]>;

export function reminderHref(id: string) {
  return `${IMPORTANT_DATES_HREF}?id=${encodeURIComponent(id)}`;
}

function birthdayInYear(birthday: string, year: number) {
  const date = `${year}${birthday.slice(-6)}`;
  return isIsoDate(date) ? date : `${year}-02-28`;
}

export function nextBirthday(birthday: string, from: string) {
  const year = Number(from.slice(0, 4));
  const date = birthdayInYear(birthday, year);
  return date >= from ? date : birthdayInYear(birthday, year + 1);
}

export function reminderDate({ date, birthday }: Pick<Reminder, "date" | "birthday">, now: Date) {
  if (!birthday) return date;
  const next = nextBirthday(birthday, localDateIso(now));
  return date > next ? date : next;
}

export function birthdayAge(birthday: string, on: string) {
  const age = Number(on.slice(0, 4)) - Number(birthday.slice(0, 4));
  return isIsoDate(birthday) && age > 0 ? age : undefined;
}

export function reminderDueAt({ date, time }: Pick<Reminder, "date" | "time">) {
  return new Date(`${date}T${time ?? DEFAULT_REMINDER_TIME}:00`);
}

export function reminderStatus(reminder: Reminder, now: Date): ReminderStatus {
  if (reminder.completedAt) return "completed";
  const today = localDateIso(now);
  const date = reminderDate(reminder, now);
  if (date < today) return "overdue";
  if (date > today) return "upcoming";
  return !reminder.birthday && reminder.time && reminderDueAt(reminder).getTime() <= now.getTime() ? "overdue" : "today";
}

function compareDue(a: Reminder, b: Reminder, now: Date) {
  return `${reminderDate(a, now)} ${a.time ?? ""}`.localeCompare(`${reminderDate(b, now)} ${b.time ?? ""}`) || a.title.localeCompare(b.title);
}

export function groupReminders(reminders: Reminder[], now: Date): ReminderGroups {
  const groups: ReminderGroups = { overdue: [], today: [], upcoming: [], completed: [] };
  for (const reminder of reminders) groups[reminderStatus(reminder, now)].push(reminder);
  for (const status of ["overdue", "today", "upcoming"] as const) groups[status].sort((a, b) => compareDue(a, b, now));
  groups.completed.sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  return groups;
}

export function dueReminders(reminders: Reminder[], now: Date) {
  const { overdue, today } = groupReminders(reminders, now);
  return [...overdue, ...today];
}

function matchesNumbers({ bill, recharge }: Reminder, term: string) {
  const digits = term.replace(/[₹,\s()+-]/g, "");
  if (!/^\d+(\.\d*)?$/.test(digits)) return false;
  return Boolean(bill?.amount?.toFixed(2).startsWith(digits)) || (digits.length >= 3 && Boolean(recharge?.number?.replace(/\D/g, "").includes(digits)));
}

export function matchesReminder(reminder: Reminder, query: string) {
  const term = query.trim().toLowerCase();
  if (!term || matchesNumbers(reminder, term)) return true;
  return [reminder.title, reminder.note, formatDate(reminder.birthday ?? reminder.date), reminder.birthday && "birthday", reminder.recharge?.provider, ...reminder.urls.map(domainOf), ...reminder.files.map((file) => file.name)].some((text) =>
    text?.toLowerCase().includes(term)
  );
}

export function reminderWhen({ date, birthday, time }: Pick<Reminder, "date" | "birthday" | "time">) {
  const day = formatDate(birthday ?? date);
  return time ? `${day}, ${formatTime(time)}` : day;
}

export function reminderDistance(reminder: Pick<Reminder, "date" | "birthday">, now: Date) {
  return relativeDay(daysUntil(reminderDate(reminder, now), localDateIso(now)));
}

export function reminderTone(reminder: Reminder, now: Date) {
  const status = reminderStatus(reminder, now);
  if (status === "completed") return "text-success";
  if (status === "overdue") return "text-destructive";
  return expiryTextClass[expiryTone(daysUntil(reminderDate(reminder, now), localDateIso(now)))];
}

export function attachmentCount(reminder: Reminder) {
  return reminder.files.length + reminder.urls.length;
}

export function nextRepeatDate(date: string, { every, day }: NonNullable<Reminder["repeat"]>) {
  const [year, month] = date.split("-").map(Number);
  const next = every === "monthly" ? new Date(Date.UTC(year, month, 1)) : new Date(Date.UTC(year + 1, month - 1, 1));
  const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

export function paymentHistory({ history }: Pick<Reminder, "history">) {
  return Array.isArray(history) ? history : [];
}

export function recentPayments(reminder: Pick<Reminder, "history">, count = 3) {
  return paymentHistory(reminder).slice(-count).reverse();
}

function withPayment(reminder: Reminder, paidAt: string) {
  const amount = reminder.bill?.amount;
  const payment = { paidOn: localDateIso(new Date(paidAt)), dueOn: reminder.date, ...(amount === undefined ? {} : { amount }) };
  return [...paymentHistory(reminder), payment].slice(-MAX_PAYMENT_HISTORY);
}

export function revertCompleted(current: Reminder, before: Reminder, updatedAt: string): Reminder {
  const next: Reminder = { ...current, date: before.date, updatedAt };
  if (before.completedAt) next.completedAt = before.completedAt;
  else delete next.completedAt;
  if (before.history) next.history = before.history;
  else delete next.history;
  return next;
}

export function withCompleted(reminder: Reminder, completedAt: string | null, updatedAt: string): Reminder {
  const next: Reminder = { ...reminder, updatedAt };
  if (reminder.birthday) {
    const today = completedAt && localDateIso(new Date(completedAt));
    if (today && reminderDate(reminder, new Date(completedAt)) === today) next.date = birthdayInYear(reminder.birthday, Number(today.slice(0, 4)) + 1);
    delete next.completedAt;
  } else if (completedAt && reminder.repeat && !reminder.completedAt) {
    next.date = nextRepeatDate(reminder.date, reminder.repeat);
    if (reminder.bill) next.history = withPayment(reminder, completedAt);
    delete next.completedAt;
  } else if (completedAt) next.completedAt = completedAt;
  else delete next.completedAt;
  return next;
}

function plannedDates(reminder: Reminder, now: Date) {
  const date = reminderDate(reminder, now);
  if (reminder.repeat) return [date, nextRepeatDate(date, reminder.repeat)];
  if (!reminder.birthday || reminderDueAt({ date, time: reminder.time }).getTime() > now.getTime()) return [date];
  return [date, birthdayInYear(reminder.birthday, Number(date.slice(0, 4)) + 1)];
}

function alertAt({ date, time }: Pick<Reminder, "date" | "time">, daysBefore: number) {
  const at = reminderDueAt({ date, time });
  at.setDate(at.getDate() - daysBefore);
  return at.getTime();
}

function alertOffsets(alertDays: number[] | undefined) {
  return alertDays && alertDays.length > 0 ? [...new Set(alertDays)] : [0];
}

export function alertSummary(alertDays: number[] | undefined, time: string | undefined) {
  const offsets = alertOffsets(alertDays).sort((a, b) => b - a);
  const before = offsets.filter((days) => days > 0).map((days) => plural(days, "day"));
  const when = [before.length > 0 && `${new Intl.ListFormat("en").format(before)} before`, offsets.includes(0) && "on the day"].filter(Boolean);
  return `You'll be notified ${when.join(", and ")}, at ${formatTime(time || DEFAULT_REMINDER_TIME)}.`;
}

export const upcomingBuckets = { week: "This week", month: "This month", later: "Later" } as const;

export type UpcomingBucket = keyof typeof upcomingBuckets;

export function upcomingBucket(date: string, today: string): UpcomingBucket {
  if (daysUntil(date, today) <= 7) return "week";
  return date.slice(0, 7) === today.slice(0, 7) ? "month" : "later";
}

export type DayKind = "bill" | "birthday" | "date" | "expiry";

export type DayMark = { date: string; kind: DayKind };

export function dayStrip(today: string, marks: readonly DayMark[], days = 30) {
  const [year, month, day] = today.split("-").map(Number);
  return Array.from({ length: days }, (_, offset) => {
    const date = localDateIso(new Date(year, month - 1, day + offset));
    const own = marks.filter((mark) => mark.date === date);
    return { date, count: own.length, kinds: [...new Set(own.map((mark) => mark.kind))] };
  });
}

export type PlanOptions = { showAmounts?: boolean; debts?: Debt[] };

const DEBT_ALERT_DAYS = [1, 0];

function whenWord(daysBefore: number) {
  return daysBefore === 0 ? "today" : daysBefore === 1 ? "tomorrow" : `in ${plural(daysBefore, "day")}`;
}

function notificationBody(reminder: Reminder, date: string, daysBefore: number, showAmounts: boolean) {
  if (reminder.salary) {
    const amount = showAmounts ? ` of ${formatInr(reminder.salary.amount)}` : "";
    return `Salary${amount} expected ${whenWord(daysBefore)}`;
  }
  if (reminder.recharge) {
    const until = formatShortDate(reminder.recharge.validUntil);
    return daysBefore === 0 ? `Recharge valid until ${until}` : `Recharge valid until ${until}, reminder ${whenWord(daysBefore)}`;
  }
  if (!reminder.birthday) {
    const when = whenWord(daysBefore);
    return daysBefore === 0 ? `Due ${reminderWhen({ ...reminder, date })}` : `Due ${when}, ${reminderWhen({ ...reminder, date })}`;
  }
  if (daysBefore > 0) return daysBefore === 1 ? "Birthday tomorrow" : `Birthday in ${plural(daysBefore, "day")}`;
  const age = birthdayAge(reminder.birthday, date);
  return age ? `Birthday today, turning ${age}` : "Birthday today";
}

function debtNotifications(debts: Debt[], now: Date, showAmounts: boolean, plan: ReminderPlan) {
  for (const debt of debts) {
    if (debt.settledAt || !debt.dueDate || debt.amount <= 0) continue;
    const title = debt.direction === "i-owe" ? `Pay ${debt.counterparty}` : `${debt.counterparty} owes you`;
    for (const daysBefore of DEBT_ALERT_DAYS) {
      const at = alertAt({ date: debt.dueDate }, daysBefore);
      const group = `debt:${debt.id}:${at}`;
      plan.activeGroups.add(group);
      if (at <= now.getTime()) continue;
      const shown = showAmounts ? `${formatInr(debt.amount)} ` : "";
      plan.planned.push({
        key: `${REMINDER_SOURCE}:${group}`,
        group,
        title,
        body: `${shown}due ${whenWord(daysBefore)}, ${formatShortDate(debt.dueDate)}`.replace(/^./, (letter) => letter.toUpperCase()),
        at,
        path: IMPORTANT_DATES_HREF,
      });
    }
  }
}

export function planReminderNotifications(reminders: Reminder[], now: Date, { showAmounts = true, debts = [] }: PlanOptions = {}): ReminderPlan {
  const plan: ReminderPlan = { planned: [], activeGroups: new Set() };
  for (const reminder of reminders) {
    if (reminder.completedAt || !reminder.notify) continue;
    for (const date of plannedDates(reminder, now)) {
      for (const daysBefore of alertOffsets(reminder.alertDays)) {
        const at = alertAt({ date, time: reminder.time }, daysBefore);
        const group = `${reminder.id}:${at}`;
        plan.activeGroups.add(group);
        if (at <= now.getTime()) continue;
        plan.planned.push({
          key: `${REMINDER_SOURCE}:${group}`,
          group,
          title: reminder.title,
          body: notificationBody(reminder, date, daysBefore, showAmounts),
          at,
          path: reminderHref(reminder.id),
        });
      }
    }
  }
  debtNotifications(debts, now, showAmounts, plan);
  plan.planned.sort((a, b) => a.at - b.at);
  plan.planned.splice(MAX_SCHEDULED_REMINDERS);
  return plan;
}

export type ReminderDraft = Pick<Reminder, "title" | "date" | "files" | "urls" | "notify"> & {
  isBirthday?: boolean;
  isBill?: boolean;
  amount?: string;
  repeat?: ReminderRepeat | "none";
  alertDays?: number[];
  time: string;
  note: string;
  isRecharge?: boolean;
  provider?: string;
  number?: string;
  validUntil?: string;
  remindOn?: string;
};

export function missesNotification({ date, time, isBirthday, repeat, alertDays }: Pick<ReminderDraft, "date" | "time" | "isBirthday" | "repeat" | "alertDays">, now: Date) {
  if (isBirthday || (repeat && repeat !== "none")) return false;
  return alertAt({ date, time: time || undefined }, Math.min(...alertOffsets(alertDays))) <= now.getTime();
}

export type ReminderErrors = Partial<Record<"title" | "date" | "time" | "note" | "amount" | "validUntil" | "remindOn", string | null>>;

function validateRemindOn(remindOn: string, validUntil: string | undefined) {
  const invalid = validateDate(remindOn, { required: true });
  if (invalid) return invalid;
  return validUntil && isIsoDate(validUntil) && remindOn > validUntil ? "Choose a day on or before the valid until date" : null;
}

export function validateReminder(draft: ReminderDraft): ReminderErrors {
  return {
    title: validateTitle(draft.title),
    date: draft.isRecharge
      ? null
      : draft.isBirthday
      ? validateBirthday(draft.date, { required: true })
      : isYearlessDate(draft.date)
        ? "Enter the year too"
        : validateDate(draft.date, { required: true }),
    time: draft.time && !TIME.test(draft.time) ? "Enter a valid time" : null,
    note: validateNotes(draft.note),
    amount: draft.isBill ? validateMoney(draft.amount ?? "", { max: BILL_AMOUNT_MAX }) ?? null : null,
    validUntil: draft.isRecharge ? validateDate(draft.validUntil ?? "", { required: true }) : null,
    remindOn: draft.isRecharge && draft.remindOn?.trim() ? validateRemindOn(draft.remindOn, draft.validUntil) : null,
  };
}

export function reminderDraft(reminder: Reminder | undefined, startAsBill = false): ReminderDraft {
  return {
    title: reminder?.title ?? "",
    isBirthday: Boolean(reminder?.birthday),
    isBill: reminder ? Boolean(reminder.bill) : startAsBill,
    isRecharge: Boolean(reminder?.recharge),
    provider: reminder?.recharge?.provider ?? "",
    number: reminder?.recharge?.number ?? "",
    validUntil: reminder?.recharge?.validUntil ?? "",
    remindOn: reminder?.recharge?.remindOn ?? "",
    amount: reminder?.bill?.amount === undefined ? "" : moneyToInput(reminder.bill.amount),
    repeat: reminder?.repeat?.every ?? (reminder || !startAsBill ? "none" : "monthly"),
    alertDays: reminder ? (reminder.alertDays ?? [0]) : startAsBill ? [3, 1, 0] : [0],
    date: reminder?.birthday ?? reminder?.date ?? "",
    time: reminder?.time ?? "",
    note: reminder?.note ?? "",
    files: reminder?.files ?? [],
    urls: reminder?.urls ?? [],
    notify: reminder?.notify ?? true,
  };
}

export function applyReminderDraft(base: Reminder | undefined, draft: ReminderDraft, { id, now }: { id: string; now: string }): Reminder {
  const recharge = draft.isRecharge && !draft.isBirthday ? draft : undefined;
  const date = recharge ? (recharge.remindOn?.trim() || recharge.validUntil?.trim() || "") : draft.date.trim();
  const amount = draft.isBill ? parseMoney(draft.amount ?? "") : undefined;
  const keepsDay = base?.repeat && base.repeat.every === draft.repeat && base.date === date;
  return {
    id: base?.id ?? id,
    title: draft.title.trim(),
    ...(draft.isBirthday
      ? { date: base && base.birthday === date ? base.date : nextBirthday(date, localDateIso(new Date(now))), birthday: date }
      : { date }),
    ...(draft.time ? { time: draft.time } : {}),
    ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
    files: draft.files,
    urls: draft.urls,
    notify: draft.notify,
    ...(draft.isBill ? { bill: amount === undefined ? {} : { amount } } : {}),
    ...(recharge
      ? {
          recharge: {
            ...(recharge.provider?.trim() ? { provider: recharge.provider.trim() } : {}),
            ...(recharge.number?.trim() ? { number: recharge.number.trim() } : {}),
            validUntil: recharge.validUntil!.trim(),
            ...(recharge.remindOn?.trim() ? { remindOn: recharge.remindOn.trim() } : {}),
          },
        }
      : {}),
    ...(base?.salary ? { salary: base.salary } : {}),
    ...(base?.debtId ? { debtId: base.debtId } : {}),
    ...(base?.links ? { links: base.links } : {}),
    ...(base?.history ? { history: base.history } : {}),
    ...(draft.repeat && draft.repeat !== "none" && !draft.isBirthday && !recharge
      ? { repeat: { every: draft.repeat, day: keepsDay ? base.repeat!.day : Number(date.slice(8, 10)) } }
      : {}),
    ...(draft.alertDays && draft.alertDays.length > 0 ? { alertDays: draft.alertDays } : {}),
    ...(base?.completedAt && !draft.isBirthday ? { completedAt: base.completedAt } : {}),
    createdAt: base?.createdAt ?? now,
    updatedAt: now,
  };
}
