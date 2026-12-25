"use client";

import { HandCoins, Plus } from "lucide-react";
import type { Debt } from "@/lib/types";
import { getDebts } from "@/lib/finance/selectors";
import { useVault } from "@/lib/vault-store";
import { Button } from "@/components/ui/button";
import { Amount } from "@/components/money/amount";
import { DebtList } from "@/components/money/debt-list";
import { MoneyPanel, type MoneyPanelToggle } from "@/components/money/money-panel";
import { useDebtEditor } from "@/components/money/use-debt-editor";

export const pendingDebts = (debts: Debt[], direction: Debt["direction"]) => debts.filter((debt) => debt.direction === direction && !debt.settledAt && debt.amount > 0);

type MoneyOwedSectionProps = MoneyPanelToggle & { show: boolean; personalDebts: number; receivables: number };

export function MoneyOwedSection({ show, personalDebts, receivables, open, onOpenChange }: MoneyOwedSectionProps) {
  const state = useVault();
  const editor = useDebtEditor();
  const debts = getDebts(state);
  const owe = pendingDebts(debts, "i-owe");
  const owedToMe = pendingDebts(debts, "owed-to-me");

  const list = (items: Debt[]) => <DebtList debts={items} show={show} onEdit={editor.edit} onPay={editor.pay} onSettle={editor.settle} onDelete={editor.remove} />;

  return (
    <MoneyPanel
      id="money-owed"
      label="Money owed"
      icon={HandCoins}
      tint="text-cat-bill"
      summary={owe.length + owedToMe.length > 0 ? `${owe.length + owedToMe.length} pending` : "Nothing pending"}
      total={owe.length > 0 ? personalDebts : undefined}
      show={show}
      tag="liability"
      open={open}
      onOpenChange={onOpenChange}
      action={
        <Button variant="ghost" className="h-11 px-3 md:h-9" aria-label="Add money owed" onClick={() => editor.add("i-owe")}>
          <Plus aria-hidden />
          Add
        </Button>
      }
    >
      <div className="flex items-baseline justify-between gap-3 border-t bg-subtle px-4 py-2 md:px-5">
        <h3 className="text-xs font-medium text-muted-foreground">I owe</h3>
        {owe.length > 0 && <Amount value={personalDebts} show={show} className="text-sm font-semibold whitespace-nowrap" />}
      </div>
      {owe.length > 0 ? list(owe) : <p className="px-4 py-3 text-sm text-muted-foreground md:px-5">Nothing you owe. Add money you owe to subtract it from your total.</p>}

      <div className="flex items-baseline justify-between gap-3 border-t bg-subtle px-4 py-2 md:px-5">
        <h3 className="text-xs font-medium text-muted-foreground">
          Owed to me <span className="font-normal">· not counted in total money</span>
        </h3>
        {owedToMe.length > 0 && <Amount value={receivables} show={show} className="text-sm font-semibold whitespace-nowrap" />}
      </div>
      {owedToMe.length > 0 ? (
        list(owedToMe)
      ) : (
        <div className="flex items-center justify-between gap-3 px-4 py-3 md:px-5">
          <p className="text-sm text-muted-foreground">Nobody owes you.</p>
          <Button variant="outline" className="h-11 shrink-0 px-3 md:h-9" onClick={() => editor.add("owed-to-me")}>
            <Plus aria-hidden />
            Add
          </Button>
        </div>
      )}
      {editor.overlays}
    </MoneyPanel>
  );
}
