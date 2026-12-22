import { daysUntil, localDateIso } from "@/lib/format";
import { activeTransactions, isFreeSms, isNearSalary, newestFirst } from "@/lib/finance/history";
import { toPaise } from "@/lib/balances";
import type { BankAccount, Debt, Holding, OwedEntry, Preferences, Reminder, SalaryConfig, Transaction } from "@/lib/types";

export const LEGACY_OWED_MIGRATION = "move-owed-to-debts";
const LEGACY_DEBT_AT = "1970-01-01T00:00:00.000Z";

export type DebtState = { debts?: Debt[]; preferences?: Pick<Preferences, "moneyOwed" | "migrationsApplied"> };

export function unmovedOwed({ debts = [], preferences }: DebtState): OwedEntry[] {
  if (preferences?.migrationsApplied?.some(({ id }) => id === LEGACY_OWED_MIGRATION)) return [];
  const moved = new Set(debts.map(({ id }) => id));
  return (preferences?.moneyOwed ?? []).filter(({ id }) => {
    if (moved.has(id)) return false;
    moved.add(id);
    return true;
  });
}

export function debtFromOwed({ id, name, amount }: OwedEntry, at = LEGACY_DEBT_AT): Debt {
  return { id, direction: "i-owe", counterparty: name, amount, createdAt: at, updatedAt: at };
}

export function getDebts(state: DebtState): Debt[] {
  return [...(state.debts ?? []), ...unmovedOwed(state).map((entry) => debtFromOwed(entry))];
}

export type NextSalary = { reminder: Reminder; config: SalaryConfig; account?: BankAccount; dueOn: string; daysLeft: number };

export function nextSalary(state: { reminders: Reminder[]; bankAccounts: BankAccount[] }, today: string): NextSalary | null {
  const [reminder] = state.reminders
    .filter((item) => item.salary && !item.completedAt)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  if (!reminder?.salary) return null;
  const config = reminder.salary;
  return {
    reminder,
    config,
    account: state.bankAccounts.find(({ id }) => id === config.accountId),
    dueOn: reminder.date,
    daysLeft: daysUntil(reminder.date, today),
  };
}

export function isSalaryInView({ config, reminder, daysLeft }: NextSalary) {
  return daysLeft <= Math.max(0, ...(config.alertDays ?? reminder.alertDays ?? []));
}

const EARLIEST_SALARY_DAYS = 15;

export type SalaryCreditQuery = { accountId: string; amount: number; dueOn: string; today: string };

export function likelySalaryCredit(state: { transactions: Transaction[] }, { accountId, amount, dueOn, today }: SalaryCreditQuery): Transaction | undefined {
  const gap = (entry: Transaction) => Math.abs(toPaise(entry.amount ?? 0) - toPaise(amount));
  const distance = (entry: Transaction) => Math.abs(daysUntil(entry.at, dueOn));
  return state.transactions
    .filter(
      (entry) =>
        isFreeSms(entry) &&
        entry.target.collection === "bankAccounts" &&
        entry.target.id === accountId &&
        entry.direction === "credit" &&
        entry.amount !== undefined &&
        isNearSalary(entry.amount, amount) &&
        daysUntil(entry.at, dueOn) >= -EARLIEST_SALARY_DAYS &&
        localDateIso(new Date(entry.at)) <= today
    )
    .sort((a, b) => distance(a) - distance(b) || gap(a) - gap(b) || newestFirst(a, b))[0];
}

export type BillPaymentQuery = { accountIds: readonly string[]; preferred?: string; amount: number; since: string; today: string };

export function likelyBillPayment(state: { transactions: Transaction[] }, { accountIds, preferred, amount, since, today }: BillPaymentQuery): Transaction | undefined {
  return state.transactions
    .filter((entry) => {
      const day = localDateIso(new Date(entry.at));
      return (
        isFreeSms(entry) &&
        entry.target.collection === "bankAccounts" &&
        accountIds.includes(entry.target.id) &&
        entry.direction === "debit" &&
        entry.amount !== undefined &&
        toPaise(entry.amount) === toPaise(amount) &&
        day >= since &&
        day <= today
      );
    })
    .sort((a, b) => Number(b.target.id === preferred) - Number(a.target.id === preferred) || newestFirst(a, b))[0];
}

export type PfSummary = { balance: number; employee: number; employer: number; other: number; contributions: Transaction[]; adjustments: Transaction[] };

export function pfSummary(state: { holdings: Holding[]; transactions: Transaction[] }, holdingId: string): PfSummary {
  const own = state.transactions.filter(({ target, kind }) => target.collection === "holdings" && target.id === holdingId && (kind === "pf-contribution" || kind === "pf-adjustment"));
  const active = activeTransactions(own).sort(newestFirst);
  const contributions = active.filter(({ kind }) => kind === "pf-contribution");
  const sum = (part: "employee" | "employer") => contributions.reduce((total, { pf }) => total + toPaise(pf?.[part] ?? 0), 0) / 100;
  const balance = state.holdings.find(({ id, kind }) => id === holdingId && kind === "pf")?.amount ?? 0;
  const employee = sum("employee");
  const employer = sum("employer");
  return {
    balance,
    employee,
    employer,
    other: (toPaise(balance) - toPaise(employee) - toPaise(employer)) / 100,
    contributions,
    adjustments: active.filter(({ kind }) => kind === "pf-adjustment"),
  };
}
