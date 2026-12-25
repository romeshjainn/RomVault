import type { BankAccount, CardStatement, CreditCard, Transaction, Reminder } from "@/lib/types";
import { daysUntil, formatShortDate, localDateIso, newId, nowIso, plural, todayIso, SOON_DAYS, URGENT_DAYS } from "@/lib/format";
import { dueDateAfter, lastStatementDate, nextStatementDate } from "@/lib/credit-cards";

export const STATEMENT_HISTORY_LIMIT = 24;
const CYCLE_TOLERANCE_DAYS = 10;

export type BillTone = "overdue" | "urgent" | "soon" | "generated" | "upcoming" | "autopay" | "paid" | "idle";

export type CardBill = {
  key: string;
  card: CreditCard;
  tone: BillTone;
  label: string;
  detail?: string;
  statement?: CardStatement;
  statementDate?: string;
  dueDate?: string;
  daysLeft?: number;
  amount?: number;
  carried?: CardStatement;
};

const TONE_RANK: Record<BillTone, number> = { overdue: 0, urgent: 1, soon: 2, generated: 3, upcoming: 4, autopay: 5, paid: 6, idle: 7 };

export const billToneClass: Record<BillTone, string> = {
  overdue: "text-destructive",
  urgent: "text-urgent",
  soon: "text-warning",
  generated: "text-info",
  upcoming: "text-info",
  autopay: "text-info",
  paid: "text-success",
  idle: "text-muted-foreground",
};

function relativeDays(days: number) {
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

function dayOf(iso: string) {
  return iso.length > 10 ? localDateIso(new Date(iso)) : iso;
}

export function statementsOf(card: Pick<CreditCard, "statements">): CardStatement[] {
  return [...(card.statements ?? [])].sort((a, b) => b.statementDate.localeCompare(a.statementDate));
}

export function isOpenStatement(statement: CardStatement | undefined): statement is CardStatement {
  return statement !== undefined && !statement.paidOn && statement.amount > 0;
}

export function openStatement(card: CreditCard) {
  const latest = statementsOf(card)[0];
  return isOpenStatement(latest) ? latest : undefined;
}

export function statementForDate(card: CreditCard, statementDate: string) {
  return statementsOf(card).find((statement) => Math.abs(daysUntil(statement.statementDate, statementDate)) <= CYCLE_TOLERANCE_DAYS);
}

function clearedSince(card: CreditCard, cycleDate: string) {
  return card.outstanding <= 0 && card.balanceUpdatedOn !== undefined && dayOf(card.balanceUpdatedOn) >= cycleDate;
}

export function isActiveCard(card: CreditCard) {
  if (card.outstanding > 0 || card.statements?.some((statement) => statement.amount > 0)) return true;
  return card.balanceUpdatedOn === undefined && !card.statements?.length;
}

export function expectedCycle(card: CreditCard, today = todayIso()) {
  if (!card.statementDay || !isActiveCard(card)) return undefined;
  const statementDate = lastStatementDate(card.statementDay, today);
  const latest = statementsOf(card)[0];
  if (latest && daysUntil(latest.statementDate, statementDate) >= -CYCLE_TOLERANCE_DAYS) return undefined;
  if (clearedSince(card, statementDate)) return undefined;
  const dueDate = card.dueDay ? dueDateAfter(statementDate, card.dueDay) : undefined;
  if (dueDate && dueDate < today && card.outstanding <= 0) return undefined;
  return { statementDate, dueDate };
}

function dueTone(days: number, later: "upcoming" | "generated"): BillTone {
  if (days <= URGENT_DAYS) return "urgent";
  return days <= SOON_DAYS ? "soon" : later;
}

const AUTOPAY_CHECK_DAYS = 3;

const missedAutopayTone = (daysLeft: number): BillTone => (daysLeft >= -AUTOPAY_CHECK_DAYS ? "soon" : "urgent");

function generatedOn(statementDate: string) {
  return `Bill generated ${formatShortDate(statementDate)}`;
}

function recordedBill(card: CreditCard, statement: CardStatement, carried: CardStatement | undefined, today: string): CardBill {
  const daysLeft = daysUntil(statement.dueDate, today);
  const when = relativeDays(daysLeft);
  const base = {
    key: `${card.id}:${statement.id}`,
    card,
    statement,
    statementDate: statement.statementDate,
    dueDate: statement.dueDate,
    daysLeft,
    amount: statement.amount,
    carried,
    detail: generatedOn(statement.statementDate),
  };
  if (daysLeft < 0 && card.autopay) return { ...base, tone: missedAutopayTone(daysLeft), label: `Autopay ran on ${formatShortDate(statement.dueDate)}. Did it go through?` };
  if (daysLeft < 0) return { ...base, tone: "overdue", label: `Overdue by ${plural(-daysLeft, "day")}` };
  if (card.autopay) return { ...base, tone: "autopay", label: `Autopay ${when}` };
  return { ...base, tone: dueTone(daysLeft, "upcoming"), label: `Due ${when}` };
}

function expectedBill(card: CreditCard, cycle: { statementDate: string; dueDate?: string }, today: string): CardBill {
  const base = {
    key: `${card.id}:${cycle.statementDate}`,
    card,
    statementDate: cycle.statementDate,
    dueDate: cycle.dueDate,
    detail: `Bill expected ${formatShortDate(cycle.statementDate)}`,
  };
  if (!cycle.dueDate) return { ...base, tone: "generated", label: "Due date not added" };
  const daysLeft = daysUntil(cycle.dueDate, today);
  const when = relativeDays(daysLeft);
  if (daysLeft < 0 && card.autopay) return { ...base, daysLeft, tone: missedAutopayTone(daysLeft), label: `Autopay was due ${when}` };
  if (daysLeft < 0) return { ...base, daysLeft, tone: "overdue", label: `Overdue by ${plural(-daysLeft, "day")}` };
  return { ...base, daysLeft, tone: dueTone(daysLeft, "generated"), label: `Due ${when}` };
}

function settledBill(card: CreditCard, latest: CardStatement | undefined, today: string): CardBill {
  const key = `${card.id}:settled`;
  const detail = card.statementDay ? `Next bill ${formatShortDate(nextStatementDate(card.statementDay, today))}` : undefined;
  if (latest) {
    const label = latest.amount > 0 && latest.paidOn ? `Paid ${formatShortDate(latest.paidOn)}` : "Nothing to pay";
    return { key, card, tone: "paid", label, detail, statement: latest, statementDate: latest.statementDate, amount: latest.amount };
  }
  if (!card.statementDay || !card.dueDay) return { key, card, tone: "idle", label: "Bill dates not added", detail };
  return card.outstanding <= 0
    ? { key, card, tone: "paid", label: "Nothing to pay", detail }
    : { key, card, tone: "idle", label: "No bill yet", detail };
}

export function getCardBills(card: CreditCard, today = todayIso()): CardBill[] {
  const [latest, ...earlier] = statementsOf(card);
  const bills: CardBill[] = [];
  if (isOpenStatement(latest)) bills.push(recordedBill(card, latest, earlier.find(isOpenStatement), today));
  const cycle = expectedCycle(card, today);
  if (cycle) bills.push(expectedBill(card, cycle, today));
  if (bills.length === 0) bills.push(settledBill(card, latest, today));
  return sortBills(bills);
}

export function sortBills(bills: CardBill[]) {
  return [...bills].sort(
    (a, b) =>
      TONE_RANK[a.tone] - TONE_RANK[b.tone] ||
      (a.daysLeft ?? Number.MAX_SAFE_INTEGER) - (b.daysLeft ?? Number.MAX_SAFE_INTEGER) ||
      a.card.nickname.localeCompare(b.card.nickname)
  );
}

export function getBills(cards: CreditCard[], today = todayIso()) {
  return sortBills(cards.flatMap((card) => getCardBills(card, today)));
}

export function lastPaymentDueDate(card: CreditCard, today = todayIso()) {
  const recorded = statementsOf(card)[0]?.dueDate;
  if (recorded) return recorded;
  if (!card.statementDay || !card.dueDay) return undefined;
  return dueDateAfter(lastStatementDate(card.statementDay, today), card.dueDay);
}

export function isAutopayCheck({ card, statement, daysLeft }: Pick<CardBill, "card" | "statement" | "daysLeft">) {
  return card.autopay && isOpenStatement(statement) && daysLeft !== undefined && daysLeft < 0;
}

export function isOpenBill(bill: CardBill) {
  return bill.tone !== "paid" && bill.tone !== "idle";
}

export function getOpenBills(cards: CreditCard[], today = todayIso()) {
  return getBills(cards, today)
    .filter(isOpenBill)
    .sort((a, b) => (a.daysLeft ?? Number.MAX_SAFE_INTEGER) - (b.daysLeft ?? Number.MAX_SAFE_INTEGER));
}

const WARNING_BELOW_DAYS = 3;

export type BillUrgency = "normal" | "warning" | "overdue";

export function billUrgency({ card, daysLeft }: Pick<CardBill, "card" | "daysLeft">): BillUrgency {
  if (daysLeft === undefined || daysLeft >= WARNING_BELOW_DAYS) return "normal";
  return daysLeft < 0 && !card.autopay ? "overdue" : "warning";
}

export function daysLeftLabel({ card, daysLeft }: Pick<CardBill, "card" | "daysLeft">) {
  if (daysLeft === undefined) return "No due date";
  if (daysLeft === 0) return "Due today";
  if (daysLeft > 0) return `${plural(daysLeft, "day")} left`;
  return card.autopay ? "Check autopay" : `${plural(-daysLeft, "day")} overdue`;
}

export function needsAttention(bill: CardBill) {
  return bill.tone === "overdue" || bill.tone === "urgent" || bill.tone === "soon";
}

export type BillsSummary = { due: number; overdue: number; dueSoon: number; missingAmount: number; attention: number };

export function summarizeBills(bills: CardBill[]): BillsSummary {
  const open = bills.filter(isOpenBill);
  return {
    due: open.reduce((sum, bill) => sum + Math.round((bill.amount ?? 0) * 100), 0) / 100,
    overdue: open.filter((bill) => bill.tone === "overdue").length,
    dueSoon: open.filter((bill) => bill.tone === "urgent" || bill.tone === "soon").length,
    missingAmount: open.filter((bill) => bill.amount === undefined).length,
    attention: open.filter(needsAttention).length,
  };
}

function withStatements(card: CreditCard, statements: CardStatement[]): CreditCard {
  return { ...card, statements: statementsOf({ statements }).slice(0, STATEMENT_HISTORY_LIMIT) };
}

export function settleStatements(card: CreditCard, at = nowIso()): CreditCard {
  const day = dayOf(at);
  const settles = (statement: CardStatement) => isOpenStatement(statement) && statement.statementDate <= day;
  if (!card.statements?.some(settles)) return card;
  return {
    ...card,
    statements: card.statements.map((statement) => (settles(statement) ? { ...statement, paidOn: day } : statement)),
  };
}

export function outstandingAfterBill(card: CreditCard, amount: number, statementDate: string) {
  const stale = card.balanceUpdatedOn === undefined || dayOf(card.balanceUpdatedOn) < statementDate;
  return stale && card.outstanding < amount ? amount : card.outstanding;
}

export function loweredBy(card: CreditCard, amount: number, since: string, until = "9999-12-31") {
  const paise = Math.round(amount * 100);
  return (card.balanceHistory ?? []).some(({ from, to, at }) => dayOf(at) >= since && dayOf(at) <= until && Math.round(from * 100) - Math.round(to * 100) === paise);
}

function paymentAlreadyCounted(card: CreditCard, amount: number, transactions: readonly Transaction[]) {
  const open = openStatement(card);
  if (!open) return false;
  const paise = Math.round(amount * 100);
  const inMessages = transactions.some(
    ({ source, target, direction, amount: paid = 0, at }) =>
      source === "sms" && target.collection === "creditCards" && target.id === card.id && direction === "credit" && Math.round(paid * 100) === paise && dayOf(at) >= open.statementDate
  );
  return inMessages || loweredBy(card, amount, open.statementDate);
}

export const STATEMENT_PAYMENT = "statement:";

export const statementPaymentId = (cardId: string, statementId: string) => `${STATEMENT_PAYMENT}${cardId}:${statementId}`;

export function isStatementPaymentUndone(cards: CreditCard[], id: string) {
  return cards.some((card) => card.statements?.some((statement) => statement.paidOn === undefined && statementPaymentId(card.id, statement.id) === id));
}

export function outstandingAfterPayment(card: CreditCard, amount: number, transactions: readonly Transaction[] = []) {
  if (paymentAlreadyCounted(card, amount, transactions)) return card.outstanding;
  return card.outstanding >= amount ? Math.round((card.outstanding - amount) * 100) / 100 : card.outstanding;
}

export type StatementInput = { statementDate: string; dueDate: string; amount: number; paid: boolean };

export function saveStatement(card: CreditCard, input: StatementInput, id?: string, today = todayIso()): CreditCard {
  const { statementDate, dueDate, amount, paid } = input;
  const statements = statementsOf(card);
  const previous = id ? statements.find((statement) => statement.id === id) : statementForDate(card, statementDate);
  const statement: CardStatement = { id: previous?.id ?? newId("bill"), statementDate, dueDate, amount };
  if (paid && amount > 0) {
    statement.paidOn = previous?.paidOn ?? today;
    if (previous?.paidOn && previous.paidFromAccountId) statement.paidFromAccountId = previous.paidFromAccountId;
  }
  return {
    ...withStatements(card, [statement, ...statements.filter((entry) => entry.id !== statement.id)]),
    statementDay: card.statementDay ?? Number(statementDate.slice(8)),
    dueDay: card.dueDay ?? Number(dueDate.slice(8)),
  };
}

export function removeStatement(card: CreditCard, id: string): CreditCard {
  return withStatements(
    card,
    statementsOf(card).filter((statement) => statement.id !== id)
  );
}

export function markStatementPaid(card: CreditCard, id: string, today = todayIso(), paidFromAccountId?: string): CreditCard {
  const paid = statementsOf(card).find((statement) => statement.id === id);
  if (!paid) return card;
  return withStatements(
    card,
    statementsOf(card).map((statement) =>
      isOpenStatement(statement) && statement.statementDate <= paid.statementDate
        ? { ...statement, paidOn: today, ...(paidFromAccountId && statement.id === id ? { paidFromAccountId } : {}) }
        : statement
    )
  );
}

export const billDebitKey = (cardId: string, statementId: string) => `card-bill:${cardId}:${statementId}`;

export function billAccounts(accounts: readonly BankAccount[]) {
  return accounts.filter(({ balance }) => balance !== undefined);
}

export function suggestedBillAccount(card: CreditCard, cards: readonly CreditCard[], accounts: readonly BankAccount[]) {
  const usable = new Set(billAccounts(accounts).map(({ id }) => id));
  const lastUsed = (owned: readonly CreditCard[]) =>
    owned
      .flatMap(({ statements = [] }) => statements)
      .filter(({ paidOn, paidFromAccountId }) => paidOn && paidFromAccountId && usable.has(paidFromAccountId))
      .sort((a, b) => b.paidOn!.localeCompare(a.paidOn!))[0]?.paidFromAccountId;
  if (card.autopay && card.autopayAccountId && usable.has(card.autopayAccountId)) return card.autopayAccountId;
  return lastUsed([card]) ?? lastUsed(cards);
}

export function withBillingDays(card: CreditCard, next: CreditCard): CreditCard {
  const open = openStatement(card);
  if (!open || !card.dueDay || !next.dueDay || card.dueDay === next.dueDay) return next;
  if (open.dueDate !== dueDateAfter(open.statementDate, card.dueDay)) return next;
  const dueDate = dueDateAfter(open.statementDate, next.dueDay);
  return withStatements(
    next,
    statementsOf(next).map((statement) => (statement.id === open.id ? { ...statement, dueDate } : statement))
  );
}

export function suggestedStatement(card: CreditCard, today = todayIso()) {
  const statementDate = card.statementDay ? lastStatementDate(card.statementDay, today) : today;
  return { statementDate, dueDate: card.dueDay ? dueDateAfter(statementDate, card.dueDay) : "" };
}

export function billsTotal(amounts: (number | undefined)[]) {
  return { count: amounts.length, total: amounts.reduce<number>((sum, amount) => sum + Math.round((amount ?? 0) * 100), 0) / 100 };
}

export function duesBefore(reminders: readonly Reminder[], bills: readonly CardBill[], end: string) {
  return billsTotal([
    ...reminders.flatMap(({ completedAt, bill, date }) => (!completedAt && bill?.amount && date <= end ? [bill.amount] : [])),
    ...bills.flatMap(({ amount, dueDate }) => (amount && dueDate && dueDate <= end ? [amount] : [])),
  ]);
}
