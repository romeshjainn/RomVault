"use client";

import { Pencil, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import type { Holding, Transaction } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { pfSummary } from "@/lib/finance/selectors";
import { useVault } from "@/lib/vault-store";
import { Button } from "@/components/ui/button";
import { DetailOverlay } from "@/components/common/detail-overlay";
import { Amount } from "@/components/money/amount";

type PfDetailProps = {
  holding: Holding | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  show: boolean;
  onContribute: () => void;
  onAdjust: () => void;
  onEdit: () => void;
  onDelete: () => void;
};

function byNewest(a: Transaction, b: Transaction) {
  return b.at.localeCompare(a.at);
}

function Stat({ label, value, show }: { label: string; value: number; show: boolean }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium">
        <Amount value={value} show={show} />
      </dd>
    </div>
  );
}

function Body({ holding, show, onContribute, onAdjust }: { holding: Holding; show: boolean; onContribute: () => void; onAdjust: () => void }) {
  const state = useVault();
  const { balance, employee, employer, other, contributions, adjustments } = pfSummary(state, holding.id);
  const history = [...contributions, ...adjustments].sort(byNewest);

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs text-muted-foreground">Total PF balance</p>
        <p className="mt-1 text-3xl font-semibold tracking-tight">
          <Amount value={balance} show={show} />
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3 rounded-lg border p-3">
        <Stat label="Your contributions" value={employee} show={show} />
        <Stat label="Employer contributions" value={employer} show={show} />
        {other !== 0 && <Stat label="Interest, opening balance and adjustments" value={other} show={show} />}
      </dl>
      {(holding.pf?.uan || holding.pf?.employer) && (
        <dl className="grid grid-cols-2 gap-3 text-sm">
          {holding.pf?.uan && (
            <div>
              <dt className="text-xs text-muted-foreground">UAN</dt>
              <dd className="mt-0.5 font-mono tabular-nums">{holding.pf.uan}</dd>
            </div>
          )}
          {holding.pf?.employer && (
            <div>
              <dt className="text-xs text-muted-foreground">Employer</dt>
              <dd className="mt-0.5">{holding.pf.employer}</dd>
            </div>
          )}
        </dl>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button className="h-11 md:h-9" onClick={onContribute}>
          <Plus aria-hidden />
          Add contribution
        </Button>
        <Button variant="outline" className="h-11 md:h-9" onClick={onAdjust}>
          <SlidersHorizontal aria-hidden />
          Adjust balance
        </Button>
      </div>
      <section aria-labelledby="pf-history" className="space-y-1">
        <h3 id="pf-history" className="text-xs font-medium text-muted-foreground">
          History
        </h3>
        {history.length === 0 ? (
          <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">No contributions yet. Salary with a PF amount, or Add contribution, will show here.</p>
        ) : (
          <ul className="divide-y">
            {history.map((entry) => {
              const adjusted = entry.kind === "pf-adjustment";
              return (
                <li key={entry.id} className="flex min-h-12 items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{adjusted ? "Balance adjusted" : "Contribution"}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {formatDate(entry.at)}
                      {entry.title && entry.title !== "Contribution" ? ` · ${entry.title}` : ""}
                    </p>
                  </div>
                  <div className="shrink-0 text-right text-sm">
                    {adjusted ? (
                      <Amount value={entry.to} show={show} />
                    ) : (
                      <>
                        <Amount value={entry.pf?.employee} show={show} className="block" />
                        {entry.pf?.employer ? <Amount value={entry.pf.employer} show={show} className="block text-xs text-muted-foreground" /> : null}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

export function PfDetail({ holding, open, onOpenChange, show, onContribute, onAdjust, onEdit, onDelete }: PfDetailProps) {
  if (!holding) return null;
  return (
    <DetailOverlay
      open={open}
      onOpenChange={onOpenChange}
      title={holding.name}
      description="Provident fund"
      footer={
        <>
          <Button variant="outline" className="h-11 flex-1 md:h-9" onClick={onEdit}>
            <Pencil aria-hidden />
            Edit
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-11 text-destructive hover:bg-destructive/10 hover:text-destructive md:size-9"
            aria-label={`Delete ${holding.name}`}
            onClick={onDelete}
          >
            <Trash2 aria-hidden />
          </Button>
        </>
      }
    >
      <Body holding={holding} show={show} onContribute={onContribute} onAdjust={onAdjust} />
    </DetailOverlay>
  );
}
