import type { LucideIcon } from "lucide-react";
import { Banknote, ChartPie, CreditCard as CreditCardIcon, Landmark, PiggyBank, TrendingUp, Wallet } from "lucide-react";
import type { BalanceChange, BankAccount, CreditCard, Debt, DebtDirection, Holding, HoldingKind, MoneyCategoryId, MoneyCountable, Transaction } from "@/lib/types";
import type { VaultState } from "@/lib/vault-store";
import { lastChangedOn, toPaise } from "@/lib/balances";
import { bankNameOf } from "@/lib/banks";
import { availableOf, owedOf, surplusOf } from "@/lib/credit-cards";
import { getDebts } from "@/lib/finance/selectors";
import { activeTransactions } from "@/lib/finance/history";
import { undoneEdits } from "@/lib/finance/ledger";
import { accountLabel } from "@/lib/selectors";

export type MoneyState = Pick<VaultState, "bankAccounts" | "holdings" | "creditCards"> & Partial<Pick<VaultState, "preferences" | "debitCards" | "debts">>;

export type MoneySource =
  | { type: "bank"; account: BankAccount }
  | { type: "holding"; holding: Holding }
  | { type: "card"; card: CreditCard };

export type MoneyEntry = {
  id: string;
  title: string;
  subtitle: string;
  amount?: number;
  note?: { label: string; amount: number };
  updatedOn?: string;
  history: BalanceChange[];
  source: MoneySource;
};

export type AddKind = HoldingKind | "bank" | "credit-card";

export type SummaryCategoryId = "bank" | "wallets" | "cash" | "investments" | "cards";

export type MoneyCategory = {
  id: SummaryCategoryId;
  label: string;
  icon: LucideIcon;
  tint: string;
  kinds: AddKind[];
  entries: MoneyEntry[];
  total: number;
};

export type MoneySummary = {
  categories: MoneyCategory[];
  total: number;
  outstanding: number;
  surplus: number;
  net: number;
  owed: number;
  creditLimit: number;
  excluded: MoneyCountable[];
  updatedOn?: string;
  count: number;
  hasCards: boolean;
  hasDues: boolean;
};

type AddKindMeta = {
  label: string;
  amountLabel: string;
  placeholder: string;
  icon: LucideIcon;
  tint: string;
};

export const CASH_ID = "cash";
export const HOLDING_NAME_MAX = 60;

export const ADD_KINDS: AddKind[] = ["bank", "wallet", "cash", "pf", "mutual-fund", "stock", "credit-card"];

export const addKinds: Record<AddKind, AddKindMeta> = {
  bank: { label: "Bank account", amountLabel: "Current balance", placeholder: "Salary account", icon: Landmark, tint: "text-cat-bank" },
  wallet: { label: "Wallet", amountLabel: "Current balance", placeholder: "Wallet name", icon: Wallet, tint: "text-cat-contact" },
  cash: { label: "Cash", amountLabel: "Current amount", placeholder: "", icon: Banknote, tint: "text-cat-vehicle" },
  pf: { label: "Provident fund", amountLabel: "Current balance", placeholder: "EPF", icon: PiggyBank, tint: "text-cat-identity" },
  "mutual-fund": { label: "Mutual fund", amountLabel: "Current value", placeholder: "Fund name", icon: ChartPie, tint: "text-cat-card" },
  stock: { label: "Stock", amountLabel: "Current value", placeholder: "Company name", icon: TrendingUp, tint: "text-cat-identity" },
  "credit-card": { label: "Credit card", amountLabel: "Amount you owe", placeholder: "Travel card", icon: CreditCardIcon, tint: "text-cat-card" },
};

export function sumMoney(amounts: (number | undefined)[]) {
  return amounts.reduce<number>((sum, amount) => sum + toPaise(amount ?? 0), 0) / 100;
}

export function entriesTotal(entries: MoneyEntry[]) {
  return sumMoney(entries.map((entry) => (entry.source.type === "card" && entry.amount !== undefined ? owedOf({ outstanding: entry.amount }) : entry.amount)));
}

export function holdingEntry(holding: Holding): MoneyEntry {
  return {
    id: holding.id,
    title: holding.name,
    subtitle: holding.kind === "cash" ? "In hand" : addKinds[holding.kind].label,
    amount: holding.amount,
    note: holding.invested === undefined ? undefined : { label: "invested", amount: holding.invested },
    updatedOn: holding.balanceUpdatedOn,
    history: holding.balanceHistory ?? [],
    source: { type: "holding", holding },
  };
}

export function bankEntry(account: BankAccount): MoneyEntry {
  return {
    id: account.id,
    title: accountLabel(account),
    subtitle: account.nickname ? bankNameOf(account.bank, account.bankName) : `${account.type} account`,
    amount: account.balance,
    updatedOn: lastChangedOn(account),
    history: account.balanceHistory ?? [],
    source: { type: "bank", account },
  };
}

export function cardEntry(card: CreditCard): MoneyEntry {
  return {
    id: card.id,
    title: card.nickname,
    subtitle: bankNameOf(card.bank, card.bankName),
    amount: card.outstanding,
    note: card.creditLimit > 0 ? { label: "available", amount: availableOf(card) } : undefined,
    updatedOn: card.balanceUpdatedOn,
    history: card.balanceHistory ?? [],
    source: { type: "card", card },
  };
}

export function newCashEntry(): MoneyEntry {
  return { ...holdingEntry({ id: CASH_ID, kind: "cash", name: "Cash", amount: 0 }), amount: undefined };
}

function openDebtTotal(state: MoneyState, direction: DebtDirection) {
  return sumMoney(getDebts(state).map((debt) => (debt.direction === direction && !debt.settledAt ? debt.amount : 0)));
}

export function getMoneySummary(state: MoneyState): MoneySummary {
  const category = (id: SummaryCategoryId, label: string, kinds: AddKind[], entries: MoneyEntry[]): MoneyCategory => {
    const { icon, tint } = addKinds[kinds[0]];
    return { id, label, icon, tint, kinds, entries, total: entriesTotal(entries) };
  };
  const held = (...kinds: HoldingKind[]) =>
    kinds.flatMap((kind) => state.holdings.filter((holding) => holding.kind === kind)).map(holdingEntry);

  const assets = [
    category("bank", "Bank accounts", ["bank"], state.bankAccounts.map(bankEntry)),
    category("wallets", "Wallets", ["wallet"], held("wallet")),
    category("cash", "Cash", ["cash"], held("cash")),
    category("investments", "PF & investments", ["mutual-fund", "stock", "pf"], held("pf", "mutual-fund", "stock")),
  ];
  const cards = category("cards", "You owe on cards", ["credit-card"], state.creditCards.map(cardEntry));
  const categories = [...assets, cards];
  const entries = categories.flatMap((item) => item.entries);
  const excluded = state.preferences?.moneyExcluded ?? [];
  const total = sumMoney(assets.filter((item) => !excluded.includes(item.id as MoneyCountable)).map((item) => item.total));
  const owed = openDebtTotal(state, "i-owe");
  const surplus = sumMoney(state.creditCards.map(surplusOf));

  return {
    categories,
    total,
    outstanding: cards.total,
    surplus,
    net: sumMoney([total, surplus, -cards.total, -owed]),
    owed,
    creditLimit: sumMoney(state.creditCards.map((card) => card.creditLimit)),
    excluded,
    updatedOn: entries
      .flatMap((entry) => entry.updatedOn ?? [])
      .sort()
      .at(-1),
    count: entries.length,
    hasCards: cards.entries.length > 0,
    hasDues: cards.entries.length > 0 || owed > 0,
  };
}

export type FinancialSummary = {
  totalMoney: number;
  cardLiabilities: number;
  personalDebts: number;
  receivables: number;
  pf: number;
  byCategory: Record<SummaryCategoryId, number>;
  byCategoryCounted: Record<SummaryCategoryId, number>;
  excluded: MoneyCountable[];
};

export function getFinancialSummary(state: MoneyState, summary: MoneySummary = getMoneySummary(state)): FinancialSummary {
  const byCategory = Object.fromEntries(summary.categories.map((category) => [category.id, category.total])) as Record<SummaryCategoryId, number>;
  const byCategoryCounted = Object.fromEntries(
    summary.categories.map((category) => [category.id, summary.excluded.includes(category.id as MoneyCountable) ? 0 : category.total])
  ) as Record<SummaryCategoryId, number>;

  return {
    totalMoney: summary.total,
    cardLiabilities: summary.outstanding,
    personalDebts: summary.owed,
    receivables: openDebtTotal(state, "owed-to-me"),
    pf: sumMoney(state.holdings.map((holding) => (holding.kind === "pf" ? holding.amount : 0))),
    byCategory,
    byCategoryCounted,
    excluded: summary.excluded,
  };
}

export const DEFAULT_MONEY_ORDER: readonly MoneyCategoryId[] = ["bank-accounts", "credit-cards", "wallets", "debit-cards", "pf-investments", "money-owed"];

function isMoneyCategoryId(id: string): id is MoneyCategoryId {
  return (DEFAULT_MONEY_ORDER as readonly string[]).includes(id);
}

export function resolveMoneyOrder(saved?: readonly string[] | null): MoneyCategoryId[] {
  const order: MoneyCategoryId[] = [];
  for (const id of saved ?? []) {
    if (isMoneyCategoryId(id) && !order.includes(id)) order.push(id);
  }
  return [...order, ...DEFAULT_MONEY_ORDER.filter((id) => !order.includes(id))];
}

export function moveMoneyCategory(order: readonly MoneyCategoryId[], id: MoneyCategoryId, toIndex: number): MoneyCategoryId[] {
  const from = order.indexOf(id);
  if (from === -1) return [...order];
  const next = order.filter((_, index) => index !== from);
  const index = Math.max(0, Math.min(next.length, Math.trunc(toIndex) || 0));
  next.splice(index, 0, id);
  return next;
}

export type MoneyCategoryTotals = Record<MoneyCategoryId, { total: number | null; count: number }>;

export function getMoneyCategoryTotals(state: MoneyState): MoneyCategoryTotals {
  const summary = getFinancialSummary(state);
  const held = (...kinds: HoldingKind[]) => state.holdings.filter((holding) => kinds.includes(holding.kind)).length;

  return {
    "bank-accounts": { total: summary.byCategory.bank, count: state.bankAccounts.length },
    "credit-cards": { total: summary.cardLiabilities, count: state.creditCards.length },
    "debit-cards": { total: null, count: state.debitCards?.length ?? 0 },
    wallets: { total: sumMoney([summary.byCategory.wallets, summary.byCategory.cash]), count: held("wallet", "cash") },
    "pf-investments": { total: summary.byCategory.investments, count: held("pf", "mutual-fund", "stock") },
    "money-owed": { total: summary.personalDebts, count: getDebts(state).filter((debt) => !debt.settledAt).length },
  };
}

export function balancePercent({ total, net }: Pick<MoneySummary, "total" | "net">) {
  return total > 0 ? Math.min(100, Math.floor((net * 100) / total)) : undefined;
}

export function getMoveTargets(state: MoneyState): MoneyEntry[] {
  const entries = getMoneySummary(state)
    .categories.filter((category) => category.id !== "cards")
    .flatMap((category) => category.entries)
    .filter(({ source }) => source.type !== "holding" || source.holding.kind !== "pf");
  const hasCash = state.holdings.some((holding) => holding.kind === "cash");
  return hasCash ? entries : [...entries, newCashEntry()];
}

export function getMoveSources(state: MoneyState): MoneyEntry[] {
  return getMoveTargets(state).filter((entry) => (entry.amount ?? 0) > 0);
}

export function canMove(from: MoneyEntry, amount: number) {
  return toPaise(amount) > 0 && toPaise(amount) <= toPaise(from.amount ?? 0);
}

export function debtProgress(debt: Debt, transactions: readonly Transaction[]) {
  const paid = sumMoney(
    activeTransactions(transactions)
      .filter(({ links, kind }) => kind === "repay" && links?.debtId === debt.id)
      .map(({ amount }) => Math.abs(amount ?? 0))
  );
  return paid > 0 ? { paid, total: sumMoney([debt.amount, paid]) } : undefined;
}

export function investmentGain({ amount, invested }: Pick<Holding, "amount" | "invested">) {
  if (!invested || invested <= 0) return undefined;
  const gain = sumMoney([amount, -invested]);
  return { gain, percent: Math.round((gain / invested) * 1000) / 10 };
}

export type MonthFlow = { month: string; moneyIn: number; moneyOut: number };

export function monthlyBankFlow(transactions: readonly Transaction[], today: string, months = 6): MonthFlow[] {
  const [year, month] = today.split("-").map(Number);
  const keyOf = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  const keys = Array.from({ length: months }, (_, index) => keyOf(new Date(year, month - months + index, 1)));
  const undone = undoneEdits(transactions);
  const moves = activeTransactions(transactions).flatMap((entry) => {
    if (entry.target.collection !== "bankAccounts" || entry.kind === "transfer" || entry.mode === "move" || undone.has(entry.id)) return [];
    const spentOrPaid = entry.mode === "spent" || entry.mode === "paid";
    const signed = entry.direction
      ? Math.abs(entry.amount ?? 0) * (entry.direction === "credit" ? 1 : -1)
      : spentOrPaid
        ? (entry.delta ?? 0)
        : 0;
    return signed ? [{ month: keyOf(new Date(entry.at)), signed }] : [];
  });
  return keys.map((key) => {
    const own = moves.filter((move) => move.month === key);
    return {
      month: key,
      moneyIn: sumMoney(own.map(({ signed }) => Math.max(signed, 0))),
      moneyOut: sumMoney(own.map(({ signed }) => Math.max(-signed, 0))),
    };
  });
}
