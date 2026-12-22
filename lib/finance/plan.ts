import { toPaise, undoBankBalance, undoHoldingAmount, undoOutstanding, withOutstanding, withPostedBalance } from "@/lib/balances";
import { billDebitKey, isOpenStatement, markStatementPaid, outstandingAfterPayment, statementPaymentId } from "@/lib/card-bills";
import { lastStatementDate, nextDateForDay, nextStatementDate } from "@/lib/credit-cards";
import { daysUntil, formatDate, formatInr, localDateIso } from "@/lib/format";
import { acceptsSms, activeTransactions, smsCandidates, surelySame, transactionIdFor, undoIdOf, type SameAnswer, type SmsLeg } from "@/lib/finance/history";
import { balanceQuestion, isReplacedByEdit, type BalanceFact } from "@/lib/finance/ledger";
import { getDebts } from "@/lib/finance/selectors";
import { CASH_ID, newCashEntry } from "@/lib/money";
import { byId } from "@/lib/selectors";
import { amountOf, planMoneySave, titleOf, withAmount } from "@/lib/transactions/balance";
import { isIsoDate } from "@/lib/validation/date";
import { MONEY_MAX } from "@/lib/validation/money";
import type { BankAccount, CreditCard, Debt, Holding, Preferences, Reminder, Transaction, TransactionKind } from "@/lib/types";
import type { CommitSave } from "@/lib/vault-store-core";

export type FinanceState = {
  bankAccounts: BankAccount[];
  holdings: Holding[];
  transactions: Transaction[];
  reminders: Reminder[];
  debts: Debt[];
  creditCards?: CreditCard[];
  preferences?: Pick<Preferences, "moneyOwed" | "migrationsApplied">;
};

export type PfAmounts = { employee: number; employer?: number };
export type SalaryInput = { reminderId: string; receivedOn: string; amount: number; pf?: PfAmounts; dueOn?: string } & SameAnswer;
export type PfContributionInput = { holdingId: string; on: string; pf: PfAmounts; note?: string };
export type PfAdjustmentInput = { holdingId: string; balance: number; on: string; note?: string };
export type SettleInput = { debtId: string; amount: number; on: string; accountId?: string } & SameAnswer;
export type TransferInput = { fromAccountId: string; toAccountId: string; amount: number; on: string; note?: string } & SameAnswer;
export type CardBillInput = { cardId: string; statementId: string; accountId: string; on: string } & SameAnswer;

export type PlanContext = { now: Date; device: Transaction["device"] };

type MoneyPlace = { collection: "bankAccounts"; item: BankAccount } | { collection: "holdings"; item: Holding };
type Touched = { before: MoneyPlace; after: MoneyPlace };

export type Receipt = {
  posted: string[];
  linked: string[];
  touched: Touched[];
  reminder?: { id: string; from: string; to: string };
  settled?: { debtId: string; amount: number };
  savedDebt?: { before?: Debt; after: Debt };
  bill?: { before: CreditCard; after: CreditCard; entryId?: string };
};

export type FinancePlan = { ok: true; duplicate: boolean; saves: CommitSave[]; receipt: Receipt } | { ok: false; reason: string; match?: Transaction; statement?: BalanceFact };

const EARLY_SALARY_DAYS = 15;
const DAY_MS = 86_400_000;

class Refusal extends Error {
  constructor(
    reason: string,
    readonly question: { match?: Transaction; statement?: BalanceFact } = {}
  ) {
    super(reason);
  }
}

function refuse(reason: string, question?: Refusal["question"]): never {
  throw new Refusal(reason, question);
}

const emptyReceipt = (): Receipt => ({ posted: [], linked: [], touched: [] });

const duplicateOf = (saves: CommitSave[] = []): FinancePlan => ({ ok: true, duplicate: true, saves, receipt: emptyReceipt() });

function planned(run: () => FinancePlan): FinancePlan {
  try {
    return run();
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, reason: error.message, ...error.question };
    throw error;
  }
}

function paiseOf(amount: number) {
  if (!Number.isFinite(amount) || toPaise(amount) <= 0) refuse("Enter an amount more than zero.");
  if (amount > MONEY_MAX) refuse("That amount is too large.");
  return toPaise(amount);
}

function pfPaise({ employee, employer = 0 }: PfAmounts) {
  if (![employee, employer].every((value) => Number.isFinite(value) && value >= 0 && value <= MONEY_MAX)) refuse("PF amounts can't be negative.");
  return toPaise(employee) + toPaise(employer);
}

function checkDate(on: string, now: Date) {
  if (!isIsoDate(on)) refuse("Choose a valid date.");
  if (on > localDateIso(now)) refuse("The date can't be in the future.");
}

function occurredAt(on: string, now: Date) {
  return on === localDateIso(now) ? now.toISOString() : new Date(`${on}T12:00:00`).toISOString();
}

function nextKey(transactions: readonly Transaction[], key: string): { id: string } | null {
  if (transactions.some((entry) => entry.source === "sms" && entry.idempotencyKey === key)) return null;
  const ids = new Set(transactions.map(({ id }) => id));
  for (let attempt = 1; ; attempt++) {
    const id = transactionIdFor(attempt === 1 ? key : `${key}:${attempt}`);
    if (!ids.has(id)) return { id };
    if (!ids.has(undoIdOf(id))) return null;
  }
}

function nextNumber(transactions: readonly Transaction[], base: string) {
  const used = transactions.map(({ idempotencyKey }) => (idempotencyKey?.startsWith(`${base}:`) ? Number.parseInt(idempotencyKey.slice(base.length + 1), 10) || 0 : 0));
  return Math.max(0, ...used) + 1;
}

function pfHolding(state: FinanceState, id: string): MoneyPlace {
  const item = byId(state.holdings, id);
  if (!item || item.kind !== "pf") refuse("That PF account no longer exists. Choose another one.");
  return { collection: "holdings", item };
}

function cashPlace(): MoneyPlace {
  const { source } = newCashEntry();
  if (source.type !== "holding") return refuse("Choose a bank account, wallet or cash.");
  return { collection: "holdings", item: source.holding };
}

function moneyPlace(state: FinanceState, id: string, { investments = false } = {}): MoneyPlace {
  const account = byId(state.bankAccounts, id);
  if (account) return { collection: "bankAccounts", item: account };
  const holding = byId(state.holdings, id);
  if (!holding && id === CASH_ID) return cashPlace();
  if (!holding) refuse("That account no longer exists. Choose another one.");
  if (holding.kind === "pf" || (!investments && holding.kind !== "wallet" && holding.kind !== "cash")) refuse("Choose a bank account, wallet or cash.");
  return { collection: "holdings", item: holding };
}

const placeSave = ({ collection, item }: MoneyPlace) => ({ key: collection, item }) as CommitSave;

function withPlaceAmount(place: MoneyPlace, paise: number, at: string): MoneyPlace {
  if (place.collection === "bankAccounts") return { ...place, item: withPostedBalance(place.item, paise / 100, at) };
  return { ...place, item: withAmount(place.collection, place.item, paise / 100, at) };
}

const nameOf = ({ collection, item }: MoneyPlace) => titleOf(collection, item);

type Movement = {
  place: MoneyPlace;
  paise: number;
  key: string;
  kind: TransactionKind;
  on: string;
  extra?: Pick<Transaction, "counterparty" | "links" | "pf" | "mode" | "reference">;
  answer?: SameAnswer;
  otherNumber?: string;
};

type Posting = { saves: CommitSave[]; posted?: string; linked?: string; touched?: Touched };

function samePayment(transactions: readonly Transaction[], leg: SmsLeg, { sameAs = [], notSame = [] }: SameAnswer = {}): Transaction | undefined {
  const chosen = transactions.find((entry) => sameAs.includes(entry.id) && acceptsSms(entry, leg));
  if (chosen) return chosen;
  const candidates = smsCandidates(transactions, leg).filter(({ id }) => !notSame.includes(id));
  const [likely] = candidates;
  if (likely && !surelySame(candidates, leg)) {
    refuse(`A bank message already shows ${formatInr(likely.amount ?? 0)} on ${formatDate(likely.at)}. Choose whether it's the same payment.`, { match: likely });
  }
  return likely;
}

function post(state: FinanceState, { place, paise, key, kind, on, extra, answer, otherNumber }: Movement, { now, device }: PlanContext): Posting | null {
  const slot = nextKey(state.transactions, key);
  if (!slot) return null;
  const from = amountOf(place.collection, place.item);
  const direction = paise < 0 ? "debit" : "credit";
  const amount = Math.abs(paise) / 100;
  if (place.collection === "bankAccounts") {
    const sms = samePayment(state.transactions, { accountId: place.item.id, direction, amount, on, kind, otherNumber }, answer);
    if (sms) return { saves: [{ key: "transactions", item: { ...sms, kind, idempotencyKey: key, ...(extra?.links ? { links: extra.links } : {}) } }], linked: sms.id };
  }
  const base: Transaction = {
    id: slot.id,
    source: "manual",
    target: { collection: place.collection, id: place.item.id },
    title: nameOf(place),
    at: occurredAt(on, now),
    device,
    direction,
    amount,
    kind,
    idempotencyKey: key,
    syncedAt: now.toISOString(),
    ...extra,
  };
  if (from === undefined) return { saves: [{ key: "transactions", item: base }], posted: base.id };
  if (place.collection === "bankAccounts" && !answer?.notIncluded?.includes(place.item.id)) {
    const statement = balanceQuestion(state.transactions, place.item, on);
    if (statement && answer?.included?.includes(place.item.id)) return { saves: [{ key: "transactions", item: { ...base, mode: "set" } }], posted: base.id };
    if (statement) refuse(`The balance of ${formatInr(statement.balance)} on ${formatDate(statement.at)} may already include this. Choose whether it does.`, { statement });
  }
  const to = toPaise(from) + paise;
  if (to < 0 && paise < 0) refuse(`${nameOf(place)} doesn't have enough balance.`);
  const after = withPlaceAmount(place, to, now.toISOString());
  const entry: Transaction = { ...base, from, to: to / 100, delta: paise / 100 };
  return { saves: [placeSave(after), { key: "transactions", item: entry }], posted: entry.id, touched: { before: place, after } };
}

function combine(postings: Posting[], rest: CommitSave[] = [], extra: Partial<Receipt> = {}): FinancePlan {
  return {
    ok: true,
    duplicate: false,
    saves: [...postings.flatMap(({ saves }) => saves), ...rest],
    receipt: {
      posted: postings.flatMap(({ posted }) => posted ?? []),
      linked: postings.flatMap(({ linked }) => linked ?? []),
      touched: postings.flatMap(({ touched }) => touched ?? []),
      ...extra,
    },
  };
}

const salaryKey = (reminderId: string, dueOn: string) => `salary:${reminderId}:${dueOn.slice(0, 7)}`;

function salaryDue({ transactions }: FinanceState, reminder: Reminder, day: number, { receivedOn, dueOn }: SalaryInput) {
  if (dueOn && isIsoDate(dueOn) && !nextKey(transactions, salaryKey(reminder.id, dueOn))) return dueOn;
  if (!dueOn) {
    const prefix = `salary:${reminder.id}:`;
    const sameDay = activeTransactions(transactions).find(
      ({ kind, idempotencyKey, at }) => kind === "salary" && idempotencyKey?.startsWith(prefix) && localDateIso(new Date(at)) === receivedOn
    );
    if (sameDay?.idempotencyKey) return nextDateForDay(day, `${sameDay.idempotencyKey.slice(prefix.length)}-01`);
  }
  if (daysUntil(reminder.date, receivedOn) <= EARLY_SALARY_DAYS) return reminder.date;
  return lastStatementDate(day, new Date(Date.parse(receivedOn) + EARLY_SALARY_DAYS * DAY_MS).toISOString().slice(0, 10));
}

export function planReceiveSalary(state: FinanceState, input: SalaryInput, context: PlanContext): FinancePlan {
  return planned(() => {
    const reminder = byId(state.reminders, input.reminderId);
    if (!reminder?.salary) refuse("This salary reminder no longer exists.");
    checkDate(input.receivedOn, context.now);
    const paise = paiseOf(input.amount);
    const contribution = input.pf ? pfPaise(input.pf) : 0;
    const day = reminder.repeat?.day ?? Number(reminder.date.slice(8, 10));
    const dueOn = salaryDue(state, reminder, day, input);
    const key = salaryKey(reminder.id, dueOn);
    const date = reminder.date > dueOn ? reminder.date : nextStatementDate(day, dueOn);
    const advanced: Reminder = { ...reminder, date, updatedAt: context.now.toISOString() };
    const advance: CommitSave[] = date === reminder.date ? [] : [{ key: "reminders", item: advanced }];

    if (!nextKey(state.transactions, key)) return duplicateOf(advance);
    const account = byId(state.bankAccounts, reminder.salary.accountId);
    if (!account) refuse("The salary account no longer exists. Edit the salary and choose another one.");
    const links = { reminderId: reminder.id };
    const credit = post(
      state,
      { place: { collection: "bankAccounts", item: account }, paise, key, kind: "salary", on: input.receivedOn, extra: { counterparty: reminder.title, links }, answer: input },
      context
    );
    if (!credit) return duplicateOf(advance);
    const postings = [credit];
    if (input.pf && contribution > 0) {
      if (!reminder.salary.pf) refuse("Choose a PF account for this salary first.");
      const pf = post(
        state,
        { place: pfHolding(state, reminder.salary.pf.holdingId), paise: contribution, key: `${key}:pf`, kind: "pf-contribution", on: input.receivedOn, extra: { links, pf: input.pf } },
        context
      );
      if (pf) postings.push(pf);
    }
    return combine(postings, advance, date === reminder.date ? {} : { reminder: { id: reminder.id, from: reminder.date, to: date } });
  });
}

const noteOf = (note?: string) => (note?.trim() ? { reference: note.trim() } : {});

export function planPfContribution(state: FinanceState, { holdingId, on, pf, note }: PfContributionInput, context: PlanContext): FinancePlan {
  return planned(() => {
    checkDate(on, context.now);
    const paise = pfPaise(pf);
    if (paise === 0) refuse("Enter an amount more than zero.");
    const key = `pf:${holdingId}:${on}:${toPaise(pf.employee)}:${toPaise(pf.employer ?? 0)}`;
    const posting = post(state, { place: pfHolding(state, holdingId), paise, key, kind: "pf-contribution", on, extra: { pf, ...noteOf(note) } }, context);
    return posting ? combine([posting]) : duplicateOf();
  });
}

export function planPfAdjustment(state: FinanceState, { holdingId, balance, on, note }: PfAdjustmentInput, context: PlanContext): FinancePlan {
  return planned(() => {
    checkDate(on, context.now);
    if (!Number.isFinite(balance) || balance < 0) refuse("The PF balance can't be negative.");
    if (balance > MONEY_MAX) refuse("That amount is too large.");
    const place = pfHolding(state, holdingId);
    const paise = toPaise(balance) - toPaise(amountOf("holdings", place.item) ?? 0);
    if (paise === 0) return duplicateOf();
    const base = `pf-adjust:${holdingId}`;
    const posting = post(state, { place, paise, key: `${base}:${nextNumber(state.transactions, base)}`, kind: "pf-adjustment", on, extra: { mode: "set", ...noteOf(note) } }, context);
    return posting ? combine([posting]) : duplicateOf();
  });
}

export function planSaveDebt(state: FinanceState, debt: Debt, { now }: PlanContext): FinancePlan {
  return planned(() => {
    const counterparty = debt.counterparty.trim();
    if (!debt.id) refuse("This entry can't be saved. Try adding it again.");
    if (!counterparty) refuse("Enter a name.");
    if (debt.dueDate && !isIsoDate(debt.dueDate)) refuse("Choose a valid due date.");
    const before = byId(state.debts, debt.id);
    const after: Debt = { ...debt, counterparty, amount: paiseOf(debt.amount) / 100 };
    if (before && JSON.stringify({ ...before, updatedAt: "" }) === JSON.stringify({ ...after, updatedAt: "" })) return duplicateOf();
    after.updatedAt = now.toISOString();
    return combine([], [{ key: "debts", item: after }], { savedDebt: { before, after } });
  });
}

const settlementsOf = (transactions: readonly Transaction[], debtId: string) =>
  activeTransactions(transactions).filter(({ links, kind }) => links?.debtId === debtId && kind === "repay");

export function planSettleDebt(state: FinanceState, { debtId, amount, on, accountId, ...answer }: SettleInput, context: PlanContext): FinancePlan {
  return planned(() => {
    const debt = getDebts(state).find(({ id }) => id === debtId);
    if (!debt) refuse("This entry no longer exists.");
    if (debt.settledAt) refuse("This is already settled.");
    checkDate(on, context.now);
    const paise = paiseOf(amount);
    const left = toPaise(debt.amount) - paise;
    if (left < 0) refuse("That's more than the pending amount.");

    const signed = debt.direction === "i-owe" ? -paise : paise;
    const base = `debt:${debtId}`;
    const key = `${base}:${nextNumber(state.transactions, base)}`;
    const extra = { counterparty: debt.counterparty, links: { debtId } };
    const posting: Posting | null = accountId
      ? post(state, { place: moneyPlace(state, accountId), paise: signed, key, kind: "repay", on, extra, answer }, context)
      : recordOnly(state, { debt, paise: signed, key, on }, context);
    if (!posting) return duplicateOf();

    const at = context.now.toISOString();
    const paid = settlementsOf(state.transactions, debtId).reduce((sum, entry) => sum + toPaise(entry.amount ?? 0), paise);
    const next: Debt = {
      ...debt,
      amount: (left === 0 ? paid : left) / 100,
      ...(left === 0 ? { settledAt: occurredAt(on, context.now) } : {}),
      ...(byId(state.debts, debtId) ? {} : { createdAt: at }),
      updatedAt: at,
    };
    return combine([posting], [{ key: "debts", item: next }], { settled: { debtId, amount: paise / 100 } });
  });
}

function recordOnly(state: FinanceState, { debt, paise, key, on }: { debt: Debt; paise: number; key: string; on: string }, { now, device }: PlanContext): Posting | null {
  const slot = nextKey(state.transactions, key);
  if (!slot) return null;
  const entry: Transaction = {
    id: slot.id,
    source: "manual",
    target: { collection: "holdings", id: debt.id },
    title: debt.counterparty,
    at: occurredAt(on, now),
    device,
    direction: paise < 0 ? "debit" : "credit",
    amount: Math.abs(paise) / 100,
    kind: "repay",
    idempotencyKey: key,
    links: { debtId: debt.id },
  };
  return { saves: [{ key: "transactions", item: entry }], posted: entry.id };
}

export function planTransfer(state: FinanceState, { fromAccountId, toAccountId, amount, on, note, ...answer }: TransferInput, context: PlanContext): FinancePlan {
  return planned(() => {
    if (fromAccountId === toAccountId) refuse("Choose two different accounts.");
    checkDate(on, context.now);
    const paise = paiseOf(amount);
    const from = moneyPlace(state, fromAccountId, { investments: true });
    const to = moneyPlace(state, toAccountId, { investments: true });
    const numberOf = ({ collection, item }: MoneyPlace) => (collection === "bankAccounts" ? item.accountNumber : undefined);
    const base = `transfer:${fromAccountId}:${toAccountId}:${on}`;
    const key = `${base}:${nextNumber(state.transactions, base)}`;
    const debit = post(state, { place: from, paise: -paise, key: `${key}:out`, kind: "transfer", on, extra: { mode: "move", counterparty: nameOf(to), ...noteOf(note) }, answer, otherNumber: numberOf(to) }, context);
    const credit = post(state, { place: to, paise, key: `${key}:in`, kind: "transfer", on, extra: { mode: "move", counterparty: nameOf(from), ...noteOf(note) }, answer, otherNumber: numberOf(from) }, context);
    return debit && credit ? combine([debit, credit]) : duplicateOf();
  });
}

function freeId(transactions: readonly Transaction[], key: string) {
  const ids = new Set(transactions.map(({ id }) => id));
  let attempt = 1;
  while (ids.has(transactionIdFor(attempt === 1 ? key : `${key}:${attempt}`))) attempt++;
  return transactionIdFor(attempt === 1 ? key : `${key}:${attempt}`);
}

function cardSaves(before: CreditCard, after: CreditCard, id: string, { now, device }: PlanContext): { item: CreditCard; entry: Transaction | null; saves: CommitSave[] } {
  const { save, entry } = planMoneySave({ collection: "creditCards", item: after, base: before, shown: before, native: false, id, at: now.toISOString() });
  const item = save ?? after;
  return { item, entry, saves: [{ key: "creditCards", item }, ...(entry ? [{ key: "transactions" as const, item: { ...entry, device } }] : [])] };
}

export function planPayCardBill(state: FinanceState, { cardId, statementId, accountId, on, ...answer }: CardBillInput, context: PlanContext): FinancePlan {
  return planned(() => {
    const card = byId(state.creditCards ?? [], cardId);
    const statement = card?.statements?.find(({ id }) => id === statementId);
    if (!card || !statement) refuse("This bill no longer exists.");
    if (!isOpenStatement(statement)) return duplicateOf();
    checkDate(on, context.now);
    if (on < statement.statementDate) refuse("The payment date can't be before the bill date.");
    const paise = paiseOf(statement.amount);
    const account = byId(state.bankAccounts, accountId);
    if (!account) refuse("That account no longer exists. Choose another one.");

    const debit = post(
      state,
      { place: { collection: "bankAccounts", item: account }, paise: -paise, key: billDebitKey(cardId, statementId), kind: "repay", on, extra: { counterparty: card.nickname }, answer },
      context
    );
    const paid = markStatementPaid(card, statementId, on, debit ? accountId : undefined);
    const next = withOutstanding(paid, outstandingAfterPayment(card, statement.amount, state.transactions), context.now.toISOString());
    const { item, entry, saves } = cardSaves(card, next, freeId(state.transactions, statementPaymentId(cardId, statementId)), context);
    return combine(debit ? [debit] : [], saves, { bill: { before: card, after: item, ...(entry ? { entryId: entry.id } : {}) } });
  });
}

function undoBill(state: FinanceState, { before, after, entryId }: NonNullable<Receipt["bill"]>, context: PlanContext): CommitSave[] {
  const current = byId(state.creditCards ?? [], before.id);
  if (!current) return [];
  const active = entryId !== undefined && activeTransactions(state.transactions).some(({ id }) => id === entryId);
  const untouched = toPaise(current.outstanding) === toPaise(after.outstanding) && current.balanceUpdatedOn === after.balanceUpdatedOn && current.balanceHistory?.[0]?.at === after.balanceHistory?.[0]?.at;
  let next = current;
  if (active && untouched) next = undoOutstanding(current, before);
  else if (active) {
    const owed = (toPaise(current.outstanding) + toPaise(before.outstanding) - toPaise(after.outstanding)) / 100;
    next = { ...withOutstanding(current, owed, context.now.toISOString()), balanceUpdatedOn: current.balanceUpdatedOn };
  }
  const statements = current.statements?.map((statement) => {
    const [old, paid] = [before, after].map((card) => card.statements?.find(({ id }) => id === statement.id));
    if (!old || old.paidOn || !paid?.paidOn || statement.paidOn !== paid.paidOn) return statement;
    const open = { ...statement };
    delete open.paidOn;
    delete open.paidFromAccountId;
    return open;
  });
  return cardSaves(current, { ...next, statements }, undoIdOf(entryId ?? before.id), context).saves;
}

function undoPlace(state: FinanceState, entry: Transaction, touched: Touched | undefined, at: string): { from: number; place: MoneyPlace } | null {
  const { target, delta } = entry;
  if (target.collection === "creditCards" || delta === undefined) return null;
  if (target.collection === "bankAccounts" && (entry.mode === "set" || isReplacedByEdit(state.transactions, entry))) return null;
  const item = target.collection === "bankAccounts" ? byId(state.bankAccounts, target.id) : byId(state.holdings, target.id);
  if (!item) return null;
  const place = { collection: target.collection, item } as MoneyPlace;
  const from = amountOf(place.collection, place.item) ?? 0;
  const untouched =
    touched && amountOf(touched.after.collection, touched.after.item) === from && touched.after.item.balanceUpdatedOn === place.item.balanceUpdatedOn;
  if (untouched && place.collection === "bankAccounts") return { from, place: { ...place, item: undoBankBalance(place.item, touched.before.item as BankAccount) } };
  if (untouched && place.collection === "holdings") return { from, place: { ...place, item: undoHoldingAmount(place.item, touched.before.item as Holding) } };
  return { from, place: withPlaceAmount(place, toPaise(from) - toPaise(delta), at) };
}

export function planUndo(state: FinanceState, receipt: Receipt, context: PlanContext): CommitSave[] {
  const { now, device } = context;
  const at = now.toISOString();
  const active = new Map(activeTransactions(state.transactions).map((entry) => [entry.id, entry]));
  const posted = receipt.posted.flatMap((id) => active.get(id) ?? []);
  const linked = receipt.linked.flatMap((id) => active.get(id) ?? []).filter(({ idempotencyKey }) => idempotencyKey !== undefined);
  const saves: CommitSave[] = [];

  for (const entry of posted) {
    const undone = undoPlace(state, entry, receipt.touched.find(({ after }) => after.item.id === entry.target.id), at);
    if (undone) saves.push(placeSave(undone.place));
    const reversal: Transaction = {
      ...entry,
      id: undoIdOf(entry.id),
      at,
      device,
      undo: true,
      idempotencyKey: `${entry.idempotencyKey}:undo`,
      direction: entry.direction === "credit" ? "debit" : "credit",
    };
    for (const field of ["from", "to", "delta", "pf", "syncedAt"] as const) delete reversal[field];
    if (undone && entry.delta !== undefined) Object.assign(reversal, { from: undone.from, to: amountOf(undone.place.collection, undone.place.item), delta: -entry.delta });
    saves.push({ key: "transactions", item: reversal });
  }
  for (const entry of linked) {
    const plain: Transaction = { ...entry };
    for (const field of ["kind", "idempotencyKey", "links"] as const) delete plain[field];
    saves.push({ key: "transactions", item: plain });
  }

  if (posted.length + linked.length > 0) {
    const reminder = receipt.reminder && byId(state.reminders, receipt.reminder.id);
    if (reminder && receipt.reminder && reminder.date === receipt.reminder.to) saves.push({ key: "reminders", item: { ...reminder, date: receipt.reminder.from, updatedAt: at } });
    const debt = receipt.settled && byId(state.debts, receipt.settled.debtId);
    if (debt && receipt.settled) {
      const { settledAt, ...open } = debt;
      const pending = settledAt ? 0 : toPaise(debt.amount);
      saves.push({ key: "debts", item: { ...open, amount: (pending + toPaise(receipt.settled.amount)) / 100, updatedAt: at } });
    }
  }
  if (receipt.bill) saves.push(...undoBill(state, receipt.bill, context));
  const saved = receipt.savedDebt;
  if (saved?.before && byId(state.debts, saved.after.id)?.updatedAt === saved.after.updatedAt) saves.push({ key: "debts", item: { ...saved.before, updatedAt: at } });
  return saves;
}
