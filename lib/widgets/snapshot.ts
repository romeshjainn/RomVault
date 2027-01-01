import type { BankAccount, CreditCard } from "@/lib/types";
import { cardDues } from "@/components/credit-cards/card-dues";
import { bankNameOf } from "@/lib/banks";
import { owedOf } from "@/lib/credit-cards";
import { formatInr, lastFour, localDateIso } from "@/lib/format";

export type WidgetItem = {
  id: string;
  label: string;
  bank: string;
  last4: string;
  updatedOn?: string;
  amount?: string;
};

export type WidgetCardItem = WidgetItem & { state: "due" | "owed" | "clear"; dueOn?: string; autopay?: boolean; used?: string; limit?: string };

export type WidgetSnapshot = { accounts: WidgetItem[]; cards: WidgetCardItem[] };

export type WidgetSource = {
  bankAccounts: BankAccount[];
  creditCards: CreditCard[];
  maskByDefault: boolean;
  today: string;
};

export type WidgetAccess = { showAmounts: boolean; selected: readonly string[] };

export const ALL_ITEMS = "*";

const LONG_NUMBER = /\d(?:[\s-]?\d){4,}/g;

function safeLabel(label: string) {
  return label.replace(LONG_NUMBER, (digits) => `··${lastFour(digits)}`).trim();
}

function updatedDay(iso: string | undefined) {
  if (!iso) return undefined;
  if (iso.length <= 10) return iso;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? undefined : localDateIso(date);
}

function base(item: BankAccount | CreditCard, number: string): WidgetItem {
  const bank = safeLabel(bankNameOf(item.bank, item.bankName));
  const updatedOn = updatedDay(item.balanceUpdatedOn);
  return { id: item.id, label: safeLabel(item.nickname) || bank, bank, last4: lastFour(number), ...(updatedOn && { updatedOn }) };
}

function accountItem(account: BankAccount, withAmount: boolean): WidgetItem {
  const item = base(account, account.accountNumber);
  if (!withAmount) return item;
  return { ...item, amount: account.balance === undefined ? "No balance yet" : formatInr(account.balance) };
}

function cardItem(card: CreditCard, today: string, withAmount: boolean, withUsage: boolean): WidgetCardItem {
  const dues = cardDues(card, today);
  const state = dues.kind;
  const pastDue = dues.lastDue && dues.lastDue < today ? dues.lastDue : undefined;
  const dueOn = state === "due" ? dues.dueDate : pastDue;
  return {
    ...base(card, card.number),
    state,
    ...(dueOn && { dueOn }),
    ...(card.autopay && { autopay: true }),
    ...(withAmount && state !== "clear" && { amount: formatInr(dues.amount) }),
    ...(withUsage && { used: formatInr(owedOf(card)) }),
    ...(withUsage && card.creditLimit > 0 && { limit: formatInr(card.creditLimit) }),
  };
}

export function buildWidgetSnapshot(source: WidgetSource, access: WidgetAccess): WidgetSnapshot {
  const allowed = access.showAmounts && !source.maskByDefault;
  const all = allowed && access.selected.includes(ALL_ITEMS);
  const withAmount = (id: string) => all || (allowed && access.selected.includes(id));
  return {
    accounts: source.bankAccounts.map((account) => accountItem(account, withAmount(account.id))),
    cards: source.creditCards.map((card) => cardItem(card, source.today, withAmount(card.id), all)),
  };
}
