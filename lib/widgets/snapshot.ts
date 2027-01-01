import type { BankAccount, CreditCard } from "@/lib/types";
import { cardDues } from "@/components/credit-cards/card-dues";
import { bankNameOf, banks } from "@/lib/banks";
import { owedOf, utilizationOf } from "@/lib/credit-cards";
import { formatInr, lastFour, localDateIso } from "@/lib/format";
import { sumMoney } from "@/lib/money";

export type WidgetItem = {
  id: string;
  label: string;
  bank: string;
  last4: string;
  brand: string;
  mark: string;
  updatedOn?: string;
  amount?: string;
};

export type WidgetCardItem = WidgetItem & { state: "due" | "owed" | "clear"; dueOn?: string; autopay?: boolean; used?: string; limit?: string; percent?: string };

export type WidgetSnapshot = { accounts: WidgetItem[]; cards: WidgetCardItem[]; total?: string; cardTotal?: string };

export type WidgetSource = {
  bankAccounts: BankAccount[];
  creditCards: CreditCard[];
  today: string;
};

export type WidgetAccess = { showAmounts: boolean; selected: readonly string[] };

export const ALL_ITEMS = "*";

const LONG_NUMBER = /\d(?:[\s-]?\d){4,}/g;

function shortInr(value: number) {
  return formatInr(value).replace(/\.00$/, "");
}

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
  return { id: item.id, label: safeLabel(item.nickname) || bank, bank, last4: lastFour(number), brand: item.bank, mark: item.bank === "other" ? bank.slice(0, 1).toUpperCase() : banks[item.bank].monogram, ...(updatedOn && { updatedOn }) };
}

function accountItem(account: BankAccount, withAmount: boolean): WidgetItem {
  const item = base(account, account.accountNumber);
  if (!withAmount) return item;
  return { ...item, amount: account.balance === undefined ? "No balance yet" : shortInr(account.balance) };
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
    ...(withAmount && state !== "clear" && { amount: shortInr(dues.amount) }),
    ...(withUsage && { used: shortInr(owedOf(card)) }),
    ...(withUsage && card.creditLimit > 0 && { limit: shortInr(card.creditLimit), percent: String(Math.min(100, Math.round(utilizationOf(card)))) }),
  };
}

export function buildWidgetSnapshot(source: WidgetSource, access: WidgetAccess): WidgetSnapshot {
  const all = access.showAmounts && access.selected.includes(ALL_ITEMS);
  const balances = source.bankAccounts.flatMap(({ balance }) => balance ?? []);
  const withAmount = (id: string) => all || (access.showAmounts && access.selected.includes(id));
  return {
    accounts: source.bankAccounts.map((account) => accountItem(account, withAmount(account.id))),
    cards: source.creditCards.map((card) => cardItem(card, source.today, withAmount(card.id), all)),
    ...(all && balances.length > 0 && { total: shortInr(sumMoney(balances)) }),
    ...(all && source.creditCards.length > 0 && { cardTotal: shortInr(sumMoney(source.creditCards.map(owedOf))) }),
  };
}
