"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { Debt, DebtDirection } from "@/lib/types";
import { haptic } from "@/lib/haptics";
import { todayIso } from "@/lib/format";
import { useFinance } from "@/lib/finance/use-finance";
import type { FinanceResult } from "@/lib/finance/use-finance";
import { useVault } from "@/lib/vault-store";
import { toastWithUndo } from "@/components/common/undo-toast";
import { DebtForm } from "@/components/money/debt-form";
import { DebtPaymentForm } from "@/components/money/debt-payment-form";

type Editing = { debt?: Debt; direction: DebtDirection; session: number };

export function useDebtEditor() {
  const { preferences, debts: stored, bankAccounts, holdings, actions } = useVault();
  const finance = useFinance();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [paying, setPaying] = useState<Debt | null>(null);
  const [payOpen, setPayOpen] = useState(false);

  function report(result: FinanceResult, message: string, onDone?: () => void) {
    if (!result.ok) {
      toast.error(result.reason);
      return;
    }
    onDone?.();
    if (result.duplicate) toast.info("That is already recorded");
    else toastWithUndo(message, result.undo);
  }

  async function save(debt: Debt) {
    const result = await finance.saveDebt(debt);
    report(result, `${debt.counterparty} saved`, () => setFormOpen(false));
    if (result.ok) haptic("success");
  }

  async function pay(input: { amount: number; on: string; accountId?: string }) {
    if (!paying) return;
    const debt = paying;
    const result = await finance.settleDebt({ debtId: debt.id, ...input });
    report(result, input.amount >= debt.amount ? `${debt.counterparty} settled` : "Payment recorded", () => setPayOpen(false));
  }

  function openPayment(debt: Debt) {
    setPaying(debt);
    setPayOpen(true);
  }

  async function settle(debt: Debt) {
    if (bankAccounts.length > 0 || holdings.some(({ kind }) => kind === "wallet" || kind === "cash")) {
      openPayment(debt);
      return;
    }
    const result = await finance.settleDebt({ debtId: debt.id, amount: debt.amount, on: todayIso() });
    report(result, `${debt.counterparty} settled`);
  }

  function remove(debt: Debt) {
    const inStore = (stored ?? []).some((item) => item.id === debt.id);
    const legacy = preferences.moneyOwed ?? [];
    const legacyEntry = legacy.some((item) => item.id === debt.id);
    const undoStore = inStore ? actions.remove("debts", debt.id) : undefined;
    if (legacyEntry) actions.setPreference("moneyOwed", legacy.filter((item) => item.id !== debt.id));
    toastWithUndo(`${debt.counterparty} deleted`, () => {
      undoStore?.();
      if (legacyEntry) actions.setPreference("moneyOwed", legacy);
    });
  }

  const overlays = (
    <>
      {editing && (
        <DebtForm key={editing.session} open={formOpen} onOpenChange={setFormOpen} debt={editing.debt} direction={editing.direction} onSave={save} />
      )}
      <DebtPaymentForm open={payOpen} onOpenChange={setPayOpen} debt={paying} onSubmit={pay} />
    </>
  );

  return {
    overlays,
    add: (direction: DebtDirection = "i-owe") => {
      setEditing((current) => ({ direction, session: (current?.session ?? 0) + 1 }));
      setFormOpen(true);
    },
    edit: (debt: Debt) => {
      setEditing((current) => ({ debt, direction: debt.direction, session: (current?.session ?? 0) + 1 }));
      setFormOpen(true);
    },
    pay: openPayment,
    settle,
    remove,
  };
}
