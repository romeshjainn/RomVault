import type { CreditCard } from "@/lib/types";
import { getCardBills, isOpenBill, lastPaymentDueDate, type BillTone } from "@/lib/card-bills";
import { owedOf } from "@/lib/credit-cards";

export type CardDues = {
  kind: "due" | "owed" | "clear";
  amount: number;
  tone: BillTone;
  autopay: boolean;
  lastDue?: string;
  dueDate?: string;
  note?: string;
};

export function cardDues(card: CreditCard, today: string): CardDues {
  const bills = getCardBills(card, today);
  const open = bills.find(isOpenBill);
  const [first] = bills;
  const note = open?.label ?? (first.tone === "expected" ? first.label : first.detail);
  const base = { autopay: Boolean(card.autopay), lastDue: lastPaymentDueDate(card), dueDate: open?.dueDate, note };
  if (open?.amount !== undefined && open.amount > 0) return { ...base, kind: "due", amount: open.amount, tone: open.tone };
  const owed = owedOf(card);
  if (owed > 0) return { ...base, kind: "owed", amount: owed, tone: "idle" };
  return { ...base, kind: "clear", amount: 0, tone: "paid" };
}

export function duesWord(dues: CardDues, overdue: boolean) {
  if (dues.kind === "clear") return "No dues";
  if (overdue) return "overdue";
  return dues.kind === "due" ? "due" : "owed";
}
