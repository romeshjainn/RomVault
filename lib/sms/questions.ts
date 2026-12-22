import { isNearSalary, matchDaysFor, undoIdOf } from "@/lib/finance/history";
import { effectIn, undoneEdits, type LedgerPosting, type PostingEffects } from "@/lib/finance/ledger";
import { daysUntil, localDateIso } from "@/lib/format";
import { targetKey } from "@/lib/sms/match";
import { signedPaise } from "@/lib/sms/reconcile";
import type { SmsRecord, SmsState } from "@/lib/sms/types";
import type { Transaction } from "@/lib/types";

const RECORDED_EARLY_MS = 10 * 60_000;
const BILL_MATCH_DAYS = 3;
const DAY_MS = 86_400_000;

export type SmsQuestion = { kind: "payment" | "balance"; fingerprint: string; postingId: string };

export function nextQuestion({ records }: Pick<SmsState, "records">): SmsQuestion | undefined {
  const asked = records.find(({ question }) => question);
  if (asked?.question) return { kind: "payment", fingerprint: asked.fingerprint, postingId: asked.question };
  const unsure = records.find((record) => record.unsure?.length);
  return unsure?.unsure && { kind: "balance", fingerprint: unsure.fingerprint, postingId: unsure.unsure[0] };
}

export function openQuestions({ records }: Pick<SmsState, "records">, transactions: readonly Transaction[]) {
  return records.filter(({ fingerprint, question, unsure }) =>
    question
      ? isQuestionOpen({ kind: "payment", fingerprint, postingId: question }, transactions)
      : unsure?.some((postingId) => isQuestionOpen({ kind: "balance", fingerprint, postingId }, transactions))
  ).length;
}

function without<K extends keyof SmsRecord>(record: SmsRecord, ...keys: K[]): Omit<SmsRecord, K> {
  const rest = { ...record };
  for (const key of keys) delete rest[key];
  return rest;
}

export function answerQuestion(state: SmsState, fingerprint: string, yes: boolean, postingId?: string): SmsState {
  const { records } = state;
  const asked = records.find((record) => record.fingerprint === fingerprint);
  if (!asked) return state;
  const replace = (next: SmsRecord): SmsState => ({ ...state, records: records.map((record) => (record === asked ? next : record)) });

  if (postingId && asked.question !== postingId && asked.unsure?.includes(postingId)) {
    const unsure = asked.unsure.filter((id) => id !== postingId);
    return replace({ ...without(asked, "unsure"), ...(unsure.length ? { unsure } : {}), included: { ...asked.included, [postingId]: yes } });
  }
  const question = asked.question;
  if (!question || (postingId && postingId !== question)) return state;
  if (!yes) return replace({ ...without(asked, "question", "postedId"), notSame: [...(asked.notSame ?? []), question] });
  if (records.some((record) => record !== asked && record.postedId === question)) return replace(without(asked, "question"));
  return replace({ ...without(asked, "question"), postedId: question });
}

export function isQuestionOpen({ kind, fingerprint, postingId }: SmsQuestion, transactions: readonly Transaction[]) {
  const ids = new Set(transactions.map(({ id }) => id));
  if (!ids.has(postingId) || ids.has(undoIdOf(postingId)) || undoneEdits(transactions).has(postingId)) return false;
  return kind === "balance" || transactions.find(({ id }) => id === `sms-${fingerprint}`)?.idempotencyKey === undefined;
}

const isLater = (record: SmsRecord, posting: LedgerPosting) => record.at > posting.recordedAt + RECORDED_EARLY_MS;

function fits(record: SmsRecord, posting: LedgerPosting) {
  const paise = signedPaise(record.target.type, record);
  if (targetKey(record.target) !== targetKey(posting.target) || Math.sign(paise) !== Math.sign(posting.paise)) return false;
  if (posting.kind === "salary" ? !isNearSalary(paise / 100, posting.paise / 100) : paise !== posting.paise) return false;
  if (posting.source === "edit" && isLater(record, posting)) return false;
  if (record.hint === "atm" && posting.kind === "transfer" && posting.other?.type !== "cash") return false;
  const days = posting.source === "bill" || posting.source === "unrecorded-bill" ? BILL_MATCH_DAYS : matchDaysFor(posting.kind);
  return Math.abs(daysUntil(posting.day, localDateIso(new Date(record.at)))) <= days;
}

const digits = (value = "") => value.replace(/\D/g, "");

function isSure(record: SmsRecord, posting: LedgerPosting) {
  if (posting.source === "bill" || posting.source === "unrecorded-bill") return true;
  if (posting.kind === "salary") return record.hint === "salary" || (record.hint === "bank-transfer" && signedPaise("bank", record) === posting.paise);
  if (posting.kind !== "transfer" || isLater(record, posting)) return false;
  if (posting.other?.type === "cash") return record.hint === "atm";
  if (posting.other?.type !== "bank") return false;
  return record.transferId !== undefined || Boolean(record.counterparty && digits(posting.other.number).endsWith(record.counterparty));
}

export type MatchContext = {
  postings: readonly LedgerPosting[];
  effects: PostingEffects;
  isUndone: (postingId: string) => boolean;
  rowOf: (fingerprint: string) => Transaction | undefined;
  wasLinked?: (record: SmsRecord) => boolean;
  isResolved?: (record: SmsRecord) => boolean;
};

export function matchPostings(records: SmsRecord[], { postings, effects, isUndone, rowOf, wasLinked = () => false, isResolved = () => false }: MatchContext): SmsRecord[] {
  const active = new Map(postings.map((posting) => [posting.id, posting]));
  const settled = (id: string) => {
    const posting = active.get(id);
    return posting !== undefined && effectIn(effects, posting) === 0;
  };
  const usedByForm = (record: SmsRecord) => rowOf(record.fingerprint)?.idempotencyKey !== undefined;
  const next = new Map<string, SmsRecord>();
  for (const record of records) {
    const { postedId, question } = record;
    if (usedByForm(record) || (postedId && isUndone(postedId))) next.set(record.fingerprint, without(record, "postedId", "question"));
    else next.set(record.fingerprint, question && (!active.has(question) || settled(question)) ? without(record, "question") : record);
  }
  const claimed = new Set([...next.values()].flatMap(({ postedId }) => postedId ?? []));

  function canMatch(record: SmsRecord, posting: LedgerPosting) {
    if (claimed.has(posting.id) || settled(posting.id) || record.notSame?.includes(posting.id) || !fits(record, posting)) return false;
    if (!rowOf(record.fingerprint)) return true;
    if (posting.source === "unrecorded-bill" || record.appliedAt === undefined) return false;
    return posting.source !== "posting" || posting.recordedAt <= record.appliedAt;
  }
  const open = [...next.values()].filter((record) => record.direction && record.amount && !record.postedId && !usedByForm(record) && !isResolved(record)).sort((a, b) => a.at - b.at);
  const choices = (record: SmsRecord) =>
    postings.filter((posting) => canMatch(record, posting)).sort((a, b) => Math.abs(a.at - record.at) - Math.abs(b.at - record.at) || a.id.localeCompare(b.id));

  const link = (record: SmsRecord, posting: LedgerPosting, unsure = false) => {
    claimed.add(posting.id);
    next.set(record.fingerprint, { ...without(record, "question"), postedId: posting.id, ...(unsure ? { question: posting.id } : {}) });
  };
  const waiting = () => open.flatMap(({ fingerprint }) => next.get(fingerprint) ?? []).filter(({ postedId }) => !postedId);
  const linkNearest = (accepts: (record: SmsRecord, posting: LedgerPosting) => boolean, unsure = false) => {
    const pairs = waiting().flatMap((record) =>
      choices(record)
        .filter((posting) => accepts(record, posting))
        .map((posting) => ({ record, posting, gap: Math.abs(posting.at - record.at) + (record.at > posting.recordedAt ? DAY_MS : 0) }))
    );
    const isContested = (posting: LedgerPosting) => {
      const rivals = new Set(pairs.filter((pair) => pair.posting === posting).map(({ record }) => record));
      return rivals.size > new Set(pairs.filter(({ record }) => rivals.has(record)).map((pair) => pair.posting)).size;
    };
    const contested = unsure ? new Set<LedgerPosting>() : new Set(pairs.map(({ posting }) => posting).filter(isContested));
    const taken = new Set<string>();
    for (const { record, posting } of pairs.sort((a, b) => a.gap - b.gap)) {
      if (taken.has(record.fingerprint) || claimed.has(posting.id) || contested.has(posting)) continue;
      taken.add(record.fingerprint);
      link(record, posting, unsure);
    }
  };
  linkNearest(isSure);
  linkNearest(wasLinked);
  linkNearest((record, { source }) => source === "edit" && !rowOf(record.fingerprint), true);
  for (const record of waiting()) if (record.question && claimed.has(record.question)) next.set(record.fingerprint, without(record, "question"));
  const asked = new Set(waiting().flatMap(({ question }) => question ?? []));
  for (const record of waiting()) {
    if (record.question) continue;
    const maybe = choices(record).find(({ id }) => !asked.has(id));
    if (!maybe) continue;
    asked.add(maybe.id);
    next.set(record.fingerprint, { ...record, question: maybe.id });
  }
  return records.map(({ fingerprint }) => next.get(fingerprint)!);
}

export function closeQuestions(records: SmsRecord[], { postings, effects }: Pick<MatchContext, "postings" | "effects">, anchors: ReadonlyMap<string, number>): SmsRecord[] {
  const active = new Map(postings.map((posting) => [posting.id, posting]));
  const claimed = new Set(records.flatMap(({ postedId, question }) => (postedId && !question ? [postedId] : [])));
  return records.map((record) => {
    let next = record;
    const posting = next.question ? active.get(next.question) : undefined;
    if (posting && effectIn(effects, posting) === 0) next = without(next, "question");
    if (!next.unsure) return next;
    const unsure = next.unsure.filter((id) => active.has(id) && !claimed.has(id) && anchors.get(targetKey(next.target)) === next.at);
    return unsure.length === next.unsure.length ? next : { ...without(next, "unsure"), ...(unsure.length ? { unsure } : {}) };
  });
}
