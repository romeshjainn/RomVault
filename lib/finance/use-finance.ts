"use client";

import { useMemo } from "react";
import { toast } from "sonner";
import {
  planPayCardBill,
  planPfAdjustment,
  planPfContribution,
  planReceiveSalary,
  planSaveDebt,
  planSettleDebt,
  planTransfer,
  planUndo,
  type CardBillInput,
  type FinancePlan,
  type FinanceState,
  type PfAdjustmentInput,
  type PfContributionInput,
  type PlanContext,
  type Receipt,
  type SalaryInput,
  type SettleInput,
  type TransferInput,
} from "@/lib/finance/plan";
import type { BalanceFact } from "@/lib/finance/ledger";
import { byId } from "@/lib/selectors";
import { isNativeAndroid } from "@/lib/sms/native";
import type { Debt, Transaction } from "@/lib/types";
import { useVault } from "@/lib/vault-store";

export type { PfAmounts } from "@/lib/finance/plan";

export type FinanceResult = { ok: true; duplicate: boolean; undo: () => void } | { ok: false; reason: string; match?: Transaction; statement?: BalanceFact };

export type Finance = {
  receiveSalary: (input: SalaryInput) => Promise<FinanceResult>;
  addPfContribution: (input: PfContributionInput) => Promise<FinanceResult>;
  adjustPf: (input: PfAdjustmentInput) => Promise<FinanceResult>;
  saveDebt: (debt: Debt) => Promise<FinanceResult>;
  settleDebt: (input: SettleInput) => Promise<FinanceResult>;
  transfer: (input: TransferInput) => Promise<FinanceResult>;
  payCardBill: (input: CardBillInput) => Promise<FinanceResult>;
};

type Actions = Pick<ReturnType<typeof useVault>["actions"], "settlePending" | "flush" | "commitSaved" | "remove">;

const NOT_SYNCED = "Some balance changes on this phone haven't synced yet. Connect to the internet and try again.";
const LOCKED = "Your vault is locked. Unlock it and try again.";
const NOT_SAVED = "That couldn't be saved. Nothing was changed. Try again.";

const context = (): PlanContext => ({ now: new Date(), device: isNativeAndroid() ? "android" : "web" });

let queue: Promise<unknown> = Promise.resolve();
const running = new Map<string, Promise<FinanceResult>>();

function inOrder<T>(run: () => Promise<T>): Promise<T> {
  const next = queue.then(run);
  queue = next.catch(() => undefined);
  return next;
}

export function createFinance(actions: Actions): Finance {
  async function freshState(): Promise<FinanceState | string> {
    if (!(await actions.settlePending())) return NOT_SYNCED;
    return (await actions.flush()) ?? LOCKED;
  }

  async function reverse(receipt: Receipt): Promise<string | null> {
    const state = await freshState();
    if (typeof state === "string") return state;
    const saved = receipt.savedDebt;
    if (saved && !saved.before) {
      if (byId(state.debts, saved.after.id)?.updatedAt === saved.after.updatedAt) actions.remove("debts", saved.after.id);
      return null;
    }
    const saves = planUndo(state, receipt, context());
    return saves.length === 0 || (await actions.commitSaved(saves)) ? null : NOT_SAVED;
  }

  function undoOf(receipt: Receipt) {
    let undone = false;
    return () => {
      if (undone) return;
      undone = true;
      void inOrder(() => reverse(receipt))
        .catch(() => NOT_SAVED)
        .then((reason) => {
          if (!reason) return;
          undone = false;
          toast.error(reason);
        });
    };
  }

  function act(name: string, input: unknown, plan: (state: FinanceState, context: PlanContext) => FinancePlan): Promise<FinanceResult> {
    const key = `${name}:${JSON.stringify(input)}`;
    const current = running.get(key);
    if (current) return current;
    const next = inOrder(async (): Promise<FinanceResult> => {
      const state = await freshState();
      if (typeof state === "string") return { ok: false, reason: state };
      const result = plan(state, context());
      if (!result.ok) return result;
      if (result.saves.length && !(await actions.commitSaved(result.saves))) return { ok: false, reason: NOT_SAVED };
      return { ok: true, duplicate: result.duplicate, undo: result.duplicate ? () => undefined : undoOf(result.receipt) };
    })
      .catch((): FinanceResult => ({ ok: false, reason: NOT_SAVED }))
      .finally(() => running.delete(key));
    running.set(key, next);
    return next;
  }

  return {
    receiveSalary: (input) => act("salary", input, (state, at) => planReceiveSalary(state, input, at)),
    addPfContribution: (input) => act("pf", input, (state, at) => planPfContribution(state, input, at)),
    adjustPf: (input) => act("pf-adjust", input, (state, at) => planPfAdjustment(state, input, at)),
    saveDebt: (debt) => act("debt", debt, (state, at) => planSaveDebt(state, debt, at)),
    settleDebt: (input) => act("settle", input, (state, at) => planSettleDebt(state, input, at)),
    transfer: (input) => act("transfer", input, (state, at) => planTransfer(state, input, at)),
    payCardBill: (input) => act("card-bill", input, (state, at) => planPayCardBill(state, input, at)),
  };
}

export function useFinance(): Finance {
  const { actions } = useVault();
  return useMemo(() => createFinance(actions), [actions]);
}
