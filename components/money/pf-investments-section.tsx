"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ChartPie, ChevronRight, Plus } from "lucide-react";
import type { Holding } from "@/lib/types";
import { haptic } from "@/lib/haptics";
import { entriesTotal, type MoneyEntry } from "@/lib/money";
import { useFinance } from "@/lib/finance/use-finance";
import type { FinanceResult } from "@/lib/finance/use-finance";
import { byId } from "@/lib/selectors";
import { useVault } from "@/lib/vault-store";
import { Button } from "@/components/ui/button";
import { toastWithUndo } from "@/components/common/undo-toast";
import { Amount } from "@/components/money/amount";
import { CategoryTag } from "@/components/money/category-tag";
import { MoneyRow } from "@/components/money/money-row";
import { PfAdjustForm } from "@/components/money/pf-adjust-form";
import { PfContributionForm } from "@/components/money/pf-contribution-form";
import { PfDetail } from "@/components/money/pf-detail";
import { PfForm } from "@/components/money/pf-form";

type PfInvestmentsSectionProps = {
  entries: MoneyEntry[];
  show: boolean;
  pf: number;
  total: number;
  onAddInvestment: () => void;
  onEdit: (entry: MoneyEntry) => void;
  onDelete: (entry: MoneyEntry) => void;
};

type Panel = { mode: "detail" | "form" | "contribution" | "adjust" | null; holdingId?: string; session: number };

const isPf = (entry: MoneyEntry) => entry.source.type === "holding" && entry.source.holding.kind === "pf";

export function PfInvestmentsSection({ entries, show, pf, total, onAddInvestment, onEdit, onDelete }: PfInvestmentsSectionProps) {
  const { holdings, actions } = useVault();
  const finance = useFinance();
  const [panel, setPanel] = useState<Panel>({ mode: null, session: 0 });
  const pfHoldings = holdings.filter((holding) => holding.kind === "pf");
  const investments = entries.filter((entry) => !isPf(entry));
  const current = panel.holdingId ? (byId(holdings, panel.holdingId) ?? null) : null;

  function openPanel(mode: Panel["mode"], holdingId?: string) {
    setPanel((value) => ({ mode, holdingId: holdingId ?? value.holdingId, session: value.session + 1 }));
  }

  function close() {
    setPanel((value) => ({ ...value, mode: null }));
  }

  function saveHolding(holding: Holding) {
    const existed = Boolean(byId(holdings, holding.id));
    actions.save("holdings", holding);
    haptic("success");
    toast.success(`${holding.name} ${existed ? "saved" : "added"}`);
    setPanel((value) => ({ mode: existed ? "detail" : null, holdingId: holding.id, session: value.session + 1 }));
  }

  function report(result: FinanceResult, message: string) {
    if (!result.ok) {
      toast.error(result.reason);
      return;
    }
    setPanel((value) => ({ ...value, mode: "detail", session: value.session + 1 }));
    if (result.duplicate) toast.info("That is already recorded");
    else toastWithUndo(message, result.undo);
  }

  function removeHolding(holding: Holding) {
    close();
    const undo = actions.remove("holdings", holding.id);
    toastWithUndo(`${holding.name} deleted`, undo);
  }

  return (
    <section id="investments" aria-labelledby="investments-heading" className="scroll-mt-20 overflow-hidden rounded-xl border bg-card shadow-card">
      <div className="flex min-h-14 items-center gap-3 py-1.5 pr-2 pl-4 md:pl-5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-current/10 text-cat-card">
          <ChartPie className="size-4" aria-hidden />
        </span>
        <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
          <h2 id="investments-heading" className="text-sm leading-tight font-semibold tracking-tight">
            PF &amp; investments
          </h2>
          <CategoryTag type="asset" />
        </span>
        {(pfHoldings.length > 0 || investments.length > 0) && <Amount value={total} show={show} className="text-sm font-semibold whitespace-nowrap" />}
        <Button variant="ghost" size="icon" className="size-11 text-muted-foreground md:size-9" aria-label="Add to PF & investments" onClick={onAddInvestment}>
          <Plus aria-hidden />
        </Button>
      </div>

      <div className="flex items-baseline justify-between gap-3 border-t bg-subtle px-4 py-2 md:px-5">
        <h3 className="text-xs font-medium text-muted-foreground">Provident fund</h3>
        <span className="flex items-center gap-1">
          {pfHoldings.length > 0 && <Amount value={pf} show={show} className="text-sm font-semibold whitespace-nowrap" />}
          <Button variant="ghost" size="icon" className="-my-2 size-11 text-muted-foreground md:size-9" aria-label="Add PF" onClick={() => openPanel("form", "")}>
            <Plus aria-hidden />
          </Button>
        </span>
      </div>
      {pfHoldings.length > 0 ? (
        <ul className="divide-y">
          {pfHoldings.map((holding) => (
            <li key={holding.id}>
              <button
                type="button"
                onClick={() => openPanel("detail", holding.id)}
                className="flex min-h-14 w-full items-center gap-3 py-2.5 pr-3 pl-4 text-left outline-none transition-colors duration-150 hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset md:pl-5"
              >
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{holding.name}</span>
                <Amount value={holding.amount} show={show} className="shrink-0 text-sm" />
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-3 text-sm text-muted-foreground md:px-5">No PF yet. Add it to track contributions from your salary.</p>
      )}

      <div className="flex items-baseline justify-between gap-3 border-t bg-subtle px-4 py-2 md:px-5">
        <h3 className="text-xs font-medium text-muted-foreground">Investments</h3>
        {investments.length > 0 && <Amount value={entriesTotal(investments)} show={show} className="text-sm font-semibold whitespace-nowrap" />}
      </div>
      {investments.length > 0 ? (
        <ul className="divide-y">
          {investments.map((entry) => (
            <MoneyRow key={entry.id} entry={entry} show={show} onEdit={onEdit} onDelete={onDelete} />
          ))}
        </ul>
      ) : (
        <p className="px-4 py-3 text-sm text-muted-foreground md:px-5">No mutual funds or stocks yet.</p>
      )}

      <PfDetail
        holding={current}
        open={panel.mode === "detail"}
        onOpenChange={(open) => !open && close()}
        show={show}
        onContribute={() => openPanel("contribution")}
        onAdjust={() => openPanel("adjust")}
        onEdit={() => openPanel("form")}
        onDelete={() => current && removeHolding(current)}
      />
      <PfForm
        key={`form-${panel.session}`}
        open={panel.mode === "form"}
        onOpenChange={(open) => !open && setPanel((value) => ({ ...value, mode: value.holdingId ? "detail" : null }))}
        holding={current ?? undefined}
        onSave={saveHolding}
      />
      <PfContributionForm
        key={`contribution-${panel.session}`}
        open={panel.mode === "contribution"}
        onOpenChange={(open) => !open && setPanel((value) => ({ ...value, mode: "detail" }))}
        onSubmit={async (input) => current && report(await finance.addPfContribution({ holdingId: current.id, ...input }), "PF contribution added")}
      />
      <PfAdjustForm
        key={`adjust-${panel.session}`}
        open={panel.mode === "adjust"}
        onOpenChange={(open) => !open && setPanel((value) => ({ ...value, mode: "detail" }))}
        balance={current?.amount ?? 0}
        onSubmit={async (input) => current && report(await finance.adjustPf({ holdingId: current.id, ...input }), "PF balance adjusted")}
      />
    </section>
  );
}
