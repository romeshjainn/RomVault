import type { CreditCard } from "@/lib/types";
import { MASKED_AMOUNT, formatDate, formatInr, todayIso } from "@/lib/format";

export function amount(value: number, visible: boolean) {
  return visible ? formatInr(value) : MASKED_AMOUNT;
}

export function ordinal(day: number) {
  const suffixes = ["th", "st", "nd", "rd"];
  const value = day % 100;
  return `${day}${suffixes[(value - 20) % 10] ?? suffixes[value] ?? suffixes[0]}`;
}

export function owedOf(card: Pick<CreditCard, "outstanding">) {
  return Math.max(0, card.outstanding);
}

export function surplusOf(card: Pick<CreditCard, "outstanding">) {
  return Math.max(0, -card.outstanding);
}

export function utilizationOf(card: Pick<CreditCard, "outstanding" | "creditLimit">) {
  return card.creditLimit > 0 ? (owedOf(card) / card.creditLimit) * 100 : 0;
}

export function availableOf(card: Pick<CreditCard, "outstanding" | "creditLimit" | "availableCredit">) {
  if (card.availableCredit !== undefined) return Math.min(card.availableCredit, card.creditLimit + surplusOf(card));
  return Math.max(0, card.creditLimit - card.outstanding);
}

export const HEALTHY_UTILIZATION = 30;

export type CreditUsage = { limit: number; used: number; available: number; percent: number; uncounted: number };

export function creditUsage(cards: CreditCard[]): CreditUsage {
  const limited = cards.filter((card) => card.creditLimit > 0);
  const sum = (amounts: number[]) => amounts.reduce((total, value) => total + Math.round(value * 100), 0) / 100;
  const limit = sum(limited.map((card) => card.creditLimit));
  const used = sum(limited.map(owedOf));
  return {
    limit,
    used,
    available: sum(limited.map(availableOf)),
    percent: utilizationOf({ creditLimit: limit, outstanding: used }),
    uncounted: cards.length - limited.length,
  };
}

export const CREDIT_LIMIT_MAX = 100_000_000;

export type UtilizationTone = "low" | "medium" | "high";

export const utilizationToneClass: Record<UtilizationTone, string> = {
  low: "text-foreground",
  medium: "text-warning",
  high: "text-destructive",
};

export const utilizationHint: Record<UtilizationTone, string> = {
  low: `Under ${HEALTHY_UTILIZATION}% — good for your credit score.`,
  medium: `Above ${HEALTHY_UTILIZATION}%. Keeping it lower helps your credit score.`,
  high: "High usage. Paying down your cards will help your credit score.",
};

export function utilizationTone(value: number): UtilizationTone {
  if (value >= 60) return "high";
  if (value >= HEALTHY_UTILIZATION) return "medium";
  return "low";
}

export function annualFeeLabel(fee?: number) {
  if (fee === undefined) return undefined;
  return fee === 0 ? "Lifetime free" : formatInr(fee);
}

function isoForDay(year: number, month: number, day: number) {
  const first = new Date(Date.UTC(year, month, 1));
  const y = first.getUTCFullYear();
  const m = first.getUTCMonth();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

function parts(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return { year, month: month - 1, day };
}

export function lastStatementDate(statementDay: number, today = todayIso()) {
  const { year, month } = parts(today);
  const thisMonth = isoForDay(year, month, statementDay);
  return thisMonth <= today ? thisMonth : isoForDay(year, month - 1, statementDay);
}

export function nextDateForDay(day: number, today = todayIso()) {
  const { year, month } = parts(today);
  const thisMonth = isoForDay(year, month, day);
  return thisMonth >= today ? thisMonth : isoForDay(year, month + 1, day);
}

export function nextStatementDate(statementDay: number, after = todayIso()) {
  const { year, month } = parts(after);
  const thisMonth = isoForDay(year, month, statementDay);
  return thisMonth > after ? thisMonth : isoForDay(year, month + 1, statementDay);
}

export function dueDateAfter(statementDate: string, dueDay: number) {
  const { year, month } = parts(statementDate);
  const sameMonth = isoForDay(year, month, dueDay);
  return sameMonth > statementDate ? sameMonth : isoForDay(year, month + 1, dueDay);
}

export function monthDay(iso: string) {
  const text = formatDate(iso);
  return { dayMonth: text.slice(0, 5), year: text.slice(6) };
}

export type BillingAmounts = { creditLimit?: number; outstanding?: number; minimumDue?: number };

export function billingWarning({ creditLimit, outstanding, minimumDue }: BillingAmounts) {
  if (outstanding !== undefined && outstanding < 0) return null;
  if (creditLimit && outstanding !== undefined && outstanding > creditLimit) {
    return "Outstanding is more than the credit limit. Double-check both amounts.";
  }
  if (minimumDue !== undefined && minimumDue > (outstanding ?? 0)) {
    return outstanding === undefined
      ? "Minimum due is set, but the amount you owe is empty. Add it from your statement."
      : "Minimum due is more than the amount you owe. Double-check both.";
  }
  return null;
}

const DUE_GAP_DAYS = 20;

export function suggestedDueDay(statementDay: number) {
  return ((statementDay - 1 + DUE_GAP_DAYS) % 31) + 1;
}
