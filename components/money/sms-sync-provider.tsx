"use client";

import { logError } from "@/lib/diagnostics/error-log";
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { SMS_SYNC } from "@/lib/sms/config";
import { isNativeAndroid, loadSmsReader } from "@/lib/sms/native";
import { readSmsState, writeSmsState } from "@/lib/sms/state-store";
import { answerQuestion, isQuestionOpen, nextQuestion, openQuestions, type SmsQuestion } from "@/lib/sms/questions";
import { runSmsSync, SmsSyncDeferred } from "@/lib/sms/sync";
import type { SmsPermission, SmsRecord, SmsState } from "@/lib/sms/types";
import { useVaultSession } from "@/lib/vault/session-provider";
import { useVault, useVaultBase, useVaultSync, type VaultState } from "@/lib/vault-store";
import { byId } from "@/lib/selectors";
import { postingUpdates } from "@/lib/finance/ledger";
import { formatDate, formatDateTime, formatInr } from "@/lib/format";
import { useShowAmounts } from "@/components/money/use-show-amounts";
import { titleOf } from "@/lib/transactions/balance";
import type { Transaction } from "@/lib/types";
import { getOfflineEnabled } from "@/lib/sync/offline-flag";
import type { SyncEngine } from "@/lib/sync/engine";
import type { SyncStatus } from "@/lib/sync/types";

type SmsSync = {
  permission: SmsPermission | null;
  running: boolean;
  error: string | null;
  last: Pick<SmsState, "lastSyncAt" | "processed" | "updates"> | null;
  questions?: number;
  review?: () => void;
  syncNow: () => void;
  enable: () => void;
  openSettings: () => void;
};

const SmsSyncContext = createContext<SmsSync | null>(null);

export const useSmsSync = () => use(SmsSyncContext);

const subscribeNever = () => () => undefined;

export const SMS_RECENT_SYNC_MS = 60_000;

const QUESTION_TOAST_ID = "sms-same-payment";

function settledStatus(engine: Pick<SyncEngine, "status" | "subscribe">): Promise<SyncStatus> {
  if (engine.status.state !== "syncing") return Promise.resolve(engine.status);
  return new Promise((resolve) => {
    const unsubscribe = engine.subscribe((status) => {
      if (status.state === "syncing") return;
      unsubscribe();
      resolve(status);
    });
  });
}

export async function needsRemotePull(engine: Pick<SyncEngine, "status" | "subscribe"> | null): Promise<boolean> {
  if (!engine) return true;
  const { lastSyncAt } = await settledStatus(engine);
  const at = lastSyncAt ? Date.parse(lastSyncAt) : Number.NaN;
  return !(Number.isFinite(at) && Date.now() - at < SMS_RECENT_SYNC_MS);
}

function messageFor(error: unknown) {
  if (error instanceof SmsSyncDeferred) return "Balance changes on this phone haven't synced yet, so your SMS were left for later. Connect to the internet and try again.";
  const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
  if (code === "permission") return "SMS access is off. Turn it on and try again.";
  if (code === "unavailable") return "Your SMS inbox couldn't be read. Try again in a moment.";
  return "SMS sync didn't finish. Your balances weren't changed by the unread messages.";
}

function movementOf({ amount, direction, counterparty, reference }: SmsRecord): Partial<Transaction> {
  return {
    ...(amount !== undefined ? { amount } : {}),
    ...(direction ? { direction } : {}),
    ...(counterparty ? { counterparty } : {}),
    ...(reference ? { reference } : {}),
  };
}

export function smsTransaction(record: SmsRecord, state: Pick<VaultState, "bankAccounts" | "creditCards">): Transaction | null {
  const collection = record.target.type === "bank" ? "bankAccounts" : "creditCards";
  const item = byId<VaultState[typeof collection][number]>(state[collection], record.target.id);
  if (!item) return null;
  const to = record.target.type === "bank" ? record.balance : record.outstanding;
  return {
    id: `sms-${record.fingerprint}`,
    source: "sms",
    target: { collection, id: item.id },
    title: titleOf(collection, item),
    at: new Date(record.at).toISOString(),
    device: "android",
    ...(record.before !== undefined && to !== undefined ? { from: record.postedId ? to : record.before } : {}),
    ...(to !== undefined ? { to } : {}),
    ...(record.postedId ? {} : movementOf(record)),
    ...(record.appliedAt !== undefined ? { syncedAt: new Date(record.appliedAt).toISOString() } : {}),
    ...(record.reference ? { reference: record.reference } : {}),
  };
}

export function smsLogUpdates(records: readonly SmsRecord[], state: Pick<VaultState, "bankAccounts" | "creditCards" | "transactions">): Transaction[] {
  return records.flatMap((record) => {
    const entry = smsTransaction(record, state);
    if (!entry) return [];
    const saved = byId(state.transactions, entry.id);
    if (!saved || record.postedId) return [entry];
    const merged: Transaction = { ...saved, ...entry };
    return (Object.keys(entry) as (keyof Transaction)[]).some((key) => JSON.stringify(saved[key]) !== JSON.stringify(entry[key])) ? [merged] : [];
  });
}

export function SmsSyncProvider({ children }: { children: React.ReactNode }) {
  const native = useSyncExternalStore(subscribeNever, isNativeAndroid, () => false);
  return native ? <NativeSmsSync>{children}</NativeSmsSync> : children;
}

function NativeSmsSync({ children }: { children: React.ReactNode }) {
  const vault = useVaultBase();
  const { actions } = useVault();
  const { phase, userId, syncNow: pullRemote, engine } = useVaultSync();
  const { getVaultKey } = useVaultSession();
  const latest = useRef({ vault, actions, pullRemote, getVaultKey, engine });
  const active = useRef(false);
  const busy = useRef(false);
  const lastAttempt = useRef(0);
  const [permission, setPermission] = useState<SmsPermission | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<SmsState | null>(null);

  useEffect(() => {
    latest.current = { vault, actions, pullRemote, getVaultKey, engine };
  });

  const [show] = useShowAmounts();
  const shown = useRef(show);
  const answerRef = useRef<(question: SmsQuestion, yes: boolean) => void>(() => undefined);

  useEffect(() => {
    shown.current = show;
  });

  const asked = useRef<SmsQuestion | null>(null);
  const merchants = useRef(new Map<string, string>());

  const ask = useCallback((state: SmsState, transactions: readonly Transaction[]) => {
    const question = nextQuestion(state);
    const record = question && state.records.find(({ fingerprint }) => fingerprint === question.fingerprint);
    const posting = question && transactions.find(({ id }) => id === question.postingId);
    if (!question || !record || !posting) {
      if (asked.current) toast.dismiss(QUESTION_TOAST_ID);
      asked.current = null;
      return;
    }
    asked.current = question;
    const money = (amount: number | undefined, hidden: string) => (shown.current && amount !== undefined ? formatInr(amount) : hidden);
    const recorded = `${posting.counterparty ?? posting.title} on ${formatDate(posting.at)}`;
    const on = formatDateTime(new Date(record.at).toISOString());
    const answer = (yes: boolean) => () => answerRef.current(question, yes);
    if (question.kind === "balance") {
      toast("Is this already in the bank's balance?", {
        id: QUESTION_TOAST_ID,
        duration: Number.POSITIVE_INFINITY,
        description: `The bank's balance${shown.current ? ` of ${formatInr(record.balance ?? record.outstanding ?? 0)}` : ""} on ${on} may already include ${recorded}.`,
        action: { label: "Included", onClick: answer(true) },
        cancel: { label: "Not included", onClick: answer(false) },
      });
      return;
    }
    const party = merchants.current.get(record.fingerprint) ?? (record.counterparty ? `account ending ${record.counterparty}` : undefined);
    const shop = party ? ` ${record.direction === "credit" ? "from" : "to"} ${party}` : "";
    toast("Is this the same payment?", {
      id: QUESTION_TOAST_ID,
      duration: Number.POSITIVE_INFINITY,
      description: `A bank message shows ${money(record.amount, "a payment")}${shop} on ${on}. You recorded ${recorded}. ${record.postedId ? "It's counted once for now." : "Both are counted for now."}`,
      action: { label: "Same", onClick: answer(true) },
      cancel: { label: "Different", onClick: answer(false) },
    });
  }, []);

  useEffect(() => {
    if (!asked.current || isQuestionOpen(asked.current, vault.state.transactions)) return;
    asked.current = null;
    toast.dismiss(QUESTION_TOAST_ID);
  }, [vault.state.transactions]);

  const sync = useCallback(
    async (force: boolean) => {
      if (!active.current || busy.current || (!force && Date.now() - lastAttempt.current < SMS_SYNC.resumeThrottleMs)) return;
      busy.current = true;
      const isActive = () => active.current;
      try {
        const reader = await loadSmsReader();
        const granted = await reader.checkPermission();
        if (!isActive()) return;
        setPermission(granted);
        if (granted !== "granted") return;
        lastAttempt.current = Date.now();
        setRunning(true);
        setError(null);
        if (force || !getOfflineEnabled()) {
          const refresh = async () => {
            if (!force && !(await needsRemotePull(latest.current.engine))) return;
            await latest.current.pullRemote();
          };
          await Promise.race([refresh().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, SMS_SYNC.remoteWaitMs))]);
        }
        if (!isActive()) return;
        const key = latest.current.getVaultKey();
        let current = latest.current.vault.state;
        const state = await runSmsSync({
          reader,
          readState: () => readSmsState(userId, key),
          writeState: (next) => writeSmsState(userId, key, next, isActive),
          settlePending: async () => {
            if (!(await latest.current.actions.settlePending())) return false;
            current = (await latest.current.actions.flush()) ?? current;
            return true;
          },
          owners: () => current,
          transactions: () => current.transactions,
          saveEffects: (effects) => {
            for (const entry of postingUpdates(effects, current.transactions)) latest.current.vault.save("transactions", entry);
          },
          onMerchant: (fingerprint, merchant) => void merchants.current.set(fingerprint, merchant),
          removeRecords: (fingerprints) => {
            for (const fingerprint of fingerprints) latest.current.actions.remove("transactions", `sms-${fingerprint}`);
          },
          saveAccount: (account) => latest.current.vault.save("bankAccounts", account),
          saveCard: (card) => latest.current.vault.save("creditCards", card),
          saveRecords: (records) => {
            for (const entry of smsLogUpdates(records, current)) latest.current.vault.save("transactions", entry);
          },
          isActive,
        });
        if (isActive()) {
          setLast(state);
          ask(state, current.transactions);
        }
      } catch (cause) {
        if (!(cause instanceof SmsSyncDeferred)) logError("sms", cause);
        if (isActive() && (force || !(cause instanceof SmsSyncDeferred))) setError(messageFor(cause));
      } finally {
        busy.current = false;
        if (isActive()) setRunning(false);
      }
    },
    [userId, ask]
  );

  useEffect(() => {
    const answer = async (question: SmsQuestion, yes: boolean) => {
      const { fingerprint, postingId } = question;
      while (busy.current) await new Promise((resolve) => setTimeout(resolve, 100));
      if (!active.current) return;
      busy.current = true;
      try {
        const key = latest.current.getVaultKey();
        const saved = await readSmsState(userId, key);
        if (!saved || !active.current || !isQuestionOpen(question, latest.current.vault.state.transactions)) return;
        const next = answerQuestion(saved, fingerprint, yes, postingId);
        if (next === saved) return;
        await writeSmsState(userId, key, next, () => active.current);
        if (next.records.some((record) => record.fingerprint === fingerprint && record.postedId === postingId)) latest.current.actions.remove("transactions", `sms-${fingerprint}`);
      } finally {
        busy.current = false;
      }
      await sync(true);
    };
    answerRef.current = (question, yes) => void answer(question, yes).catch((cause) => setError(messageFor(cause)));
  }, [userId, sync]);

  useEffect(() => {
    if (phase !== "ready" || !userId) return;
    active.current = true;
    const onVisible = () => {
      if (document.visibilityState === "visible") void sync(false);
    };
    const start = async () => {
      const saved = await readSmsState(userId, latest.current.getVaultKey()).catch(() => null);
      if (active.current && saved) setLast(saved);
      await sync(false);
    };
    void start().catch(() => undefined);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active.current = false;
      toast.dismiss(QUESTION_TOAST_ID);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [phase, userId, sync]);

  const { transactions } = vault.state;
  const questions = useMemo(() => (last ? openQuestions(last, transactions) : 0), [last, transactions]);

  const value = useMemo<SmsSync>(
    () => ({
      permission,
      running,
      error,
      last,
      questions,
      review: () => last && ask(last, transactions),
      syncNow: () => void sync(true),
      enable: () => {
        void loadSmsReader()
          .then((reader) => reader.requestPermission())
          .then((granted) => {
            setPermission(granted);
            if (granted === "granted") void sync(true);
          })
          .catch((cause) => setError(messageFor(cause)));
      },
      openSettings: () => {
        void loadSmsReader()
          .then((reader) => reader.openSettings())
          .catch((cause) => setError(messageFor(cause)));
      },
    }),
    [permission, running, error, last, questions, transactions, ask, sync]
  );

  return <SmsSyncContext value={value}>{children}</SmsSyncContext>;
}
