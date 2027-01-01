import type { Debt } from "@/lib/types";
import type { MoneySummary } from "@/lib/money";
import { billUrgency, type CardBill } from "@/lib/card-bills";
import { daysUntil, formatDayMonth, formatShortDate, plural } from "@/lib/format";
import { ATTENTION_WINDOW_DAYS, type AttentionTone } from "@/components/dashboard/attention-items";

export type KpiNote = { text: string; tone: AttentionTone };

export type KpiNotes = { total?: string; cards?: KpiNote; debts?: KpiNote };

function toneFor(days: number, overdue: boolean): AttentionTone {
  if (overdue) return "destructive";
  return days <= ATTENTION_WINDOW_DAYS ? "warning" : "neutral";
}

export function cardsNote(bills: CardBill[]): KpiNote {
  const [next] = bills
    .filter((bill): bill is CardBill & { dueDate: string; daysLeft: number } => Boolean(bill.dueDate) && bill.daysLeft !== undefined)
    .sort((a, b) => a.daysLeft - b.daysLeft);
  if (!next) return { text: "No bill due", tone: "neutral" };
  return { text: `Next due ${formatDayMonth(next.dueDate)}`, tone: toneFor(next.daysLeft, billUrgency(next) === "overdue") };
}

export function debtsNote(debts: Debt[], today: string): KpiNote | undefined {
  const open = debts.filter((debt) => debt.direction === "i-owe" && !debt.settledAt && debt.amount > 0);
  if (open.length === 0) return undefined;
  const people = new Set(open.map((debt) => debt.counterparty.trim().toLowerCase())).size;
  const [next] = open.flatMap((debt) => debt.dueDate ?? []).sort();
  const who = plural(people, "person", "people");
  if (!next) return { text: who, tone: "neutral" };
  const days = daysUntil(next, today);
  return { text: `${who}, next due ${formatShortDate(next)}`, tone: toneFor(days, days < 0) };
}

export function updatedLabel(updatedOn: string | undefined, today: string) {
  if (!updatedOn) return undefined;
  const age = -daysUntil(updatedOn, today);
  if (!Number.isFinite(age)) return undefined;
  if (age <= 0) return "Updated today";
  if (age === 1) return "Updated yesterday";
  return `Updated ${plural(age, "day")} ago`;
}

export function totalNote(summary: Pick<MoneySummary, "updatedOn" | "excluded" | "categories">, today: string) {
  const excluded = summary.categories.filter((category) => (summary.excluded as string[]).includes(category.id)).map((category) => category.label);
  const parts = [updatedLabel(summary.updatedOn, today), excluded.length > 0 && `${excluded.join(", ")} not counted`].filter(
    (part): part is string => Boolean(part)
  );
  return parts.length > 0 ? parts.join(". ") : undefined;
}
