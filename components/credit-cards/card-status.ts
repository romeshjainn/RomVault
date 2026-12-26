import type { CreditCard } from "@/lib/types";
import { getOpenBills } from "@/lib/card-bills";
import { creditUsage } from "@/lib/credit-cards";
import { sumMoney } from "@/lib/money";
import { cardDues } from "@/components/credit-cards/card-dues";

export type CardStatusFilter = "all" | "overdue" | "soon" | "dues" | "paid";

export const cardStatusLabels: Record<CardStatusFilter, string> = {
  all: "All",
  overdue: "Overdue",
  soon: "Due soon",
  dues: "Has dues",
  paid: "Paid",
};

export const CARD_STATUS_FILTERS = Object.keys(cardStatusLabels) as CardStatusFilter[];

export function matchesStatus(card: CreditCard, filter: CardStatusFilter, today: string) {
  if (filter === "all") return true;
  const dues = cardDues(card, today);
  if (filter === "overdue") return dues.tone === "overdue";
  if (filter === "soon") return dues.tone === "urgent" || dues.tone === "soon";
  if (filter === "dues") return dues.kind !== "clear";
  return dues.kind === "clear";
}

export function statusCounts(cards: CreditCard[], today: string): Record<CardStatusFilter, number> {
  return Object.fromEntries(
    CARD_STATUS_FILTERS.map((filter) => [filter, cards.filter((card) => matchesStatus(card, filter, today)).length])
  ) as Record<CardStatusFilter, number>;
}

export type CardPortfolio = { dueThisCycle: number; overdue: number; open: number; nextDue?: string; limit: number; percent: number; uncounted: number };

export function cardPortfolio(cards: CreditCard[], today: string): CardPortfolio {
  const dues = cards.map((card) => cardDues(card, today));
  const bills = getOpenBills(cards, today);
  const nextDue = bills.find((bill) => bill.dueDate && (bill.daysLeft ?? 0) >= 0)?.dueDate;
  const { limit, percent, uncounted } = creditUsage(cards);
  return {
    dueThisCycle: sumMoney(dues.filter((item) => item.kind === "due").map((item) => item.amount)),
    overdue: bills.filter((bill) => bill.tone === "overdue").length,
    open: bills.length,
    nextDue,
    limit,
    percent,
    uncounted,
  };
}
