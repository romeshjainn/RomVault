import type { BalanceTracking, BankAccount, CreditCard, Holding } from "@/lib/types";
import { settleStatements } from "@/lib/card-bills";
import { localDateIso, nowIso } from "@/lib/format";

export const BALANCE_HISTORY_LIMIT = 20;

export const toPaise = (amount: number) => Math.round(amount * 100);

export function sameAmount(a: number | undefined, b: number | undefined) {
  return a === undefined || b === undefined ? a === b : toPaise(a) === toPaise(b);
}

function track(item: BalanceTracking, from: number | undefined, to: number, at: string): BalanceTracking {
  const history = item.balanceHistory ?? [];
  return {
    balanceUpdatedOn: at,
    balanceHistory: from === undefined ? history : [{ from, to, at }, ...history].slice(0, BALANCE_HISTORY_LIMIT),
  };
}

export function withBankBalance(account: BankAccount, balance: number | undefined, at = nowIso()): BankAccount {
  if (sameAmount(account.balance, balance)) return account;
  if (balance === undefined) return { ...account, balance, balanceUpdatedOn: undefined };
  return { ...account, balance, ...track(account, account.balance, balance, at) };
}

export function confirmBalance<T extends BalanceTracking>(item: T, at = nowIso()): T {
  return { ...item, balanceUpdatedOn: at };
}

export function withPostedBalance(account: BankAccount, balance: number, at = nowIso()): BankAccount {
  if (account.balance === undefined || sameAmount(account.balance, balance)) return account;
  return { ...account, balance, balanceHistory: track(account, account.balance, balance, at).balanceHistory };
}

export function lastChangedOn({ balanceUpdatedOn, balanceHistory }: BalanceTracking): string | undefined {
  const changed = balanceHistory?.[0]?.at;
  return changed && balanceUpdatedOn && changed > balanceUpdatedOn ? changed : balanceUpdatedOn;
}

function isBillPayment(card: CreditCard, outstanding: number, at: string) {
  const paise = toPaise(card.outstanding) - toPaise(outstanding);
  const day = localDateIso(new Date(at));
  return card.balanceUpdatedOn !== undefined && Boolean(card.statements?.some(({ paidOn, amount }) => paidOn === day && toPaise(amount) === paise));
}

export function withOutstanding(card: CreditCard, outstanding: number, at = nowIso()): CreditCard {
  if (sameAmount(card.outstanding, outstanding)) return card;
  return {
    ...(outstanding <= 0 ? settleStatements(card, at) : card),
    outstanding,
    availableCredit: undefined,
    minimumDue: Math.max(0, Math.min(card.minimumDue, outstanding)),
    ...track(card, card.outstanding, outstanding, at),
    ...(isBillPayment(card, outstanding, at) ? { balanceUpdatedOn: card.balanceUpdatedOn } : {}),
  };
}

export function withAvailableCredit(card: CreditCard, availableCredit: number | undefined): CreditCard {
  return sameAmount(card.availableCredit, availableCredit) ? card : { ...card, availableCredit };
}

export function undoBankBalance(current: BankAccount, before: BankAccount): BankAccount {
  return { ...current, balance: before.balance, balanceUpdatedOn: before.balanceUpdatedOn, balanceHistory: before.balanceHistory };
}

export function undoHoldingAmount(current: Holding, before: Holding): Holding {
  return { ...current, amount: before.amount, balanceUpdatedOn: before.balanceUpdatedOn, balanceHistory: before.balanceHistory };
}

export function undoOutstanding(current: CreditCard, before: CreditCard): CreditCard {
  const settled = current.outstanding <= 0 && before.outstanding > 0;
  return {
    ...current,
    outstanding: before.outstanding,
    availableCredit: before.availableCredit,
    minimumDue: before.minimumDue,
    balanceUpdatedOn: before.balanceUpdatedOn,
    balanceHistory: before.balanceHistory,
    ...(settled
      ? {
          statements: current.statements?.map((statement) => {
            const old = before.statements?.find((item) => item.id === statement.id);
            return old && !old.paidOn ? { ...statement, paidOn: undefined } : statement;
          }),
        }
      : {}),
  };
}

export function withHoldingAmount(holding: Holding, amount: number, at = nowIso()): Holding {
  if (sameAmount(holding.amount, amount)) return holding;
  return { ...holding, amount, ...track(holding, holding.amount, amount, at) };
}
