import Link from "next/link";
import { cn } from "@/lib/utils";
import { trendChange, type FinancialSummary, type TrendPoint } from "@/lib/money";
import { Amount } from "@/components/money/amount";
import { Sparkline } from "@/components/finance/sparkline";
import type { AttentionTone } from "@/components/dashboard/attention-items";
import type { KpiNote, KpiNotes } from "@/components/dashboard/kpi-notes";

type MoneyKpisProps = {
  summary: Pick<FinancialSummary, "totalMoney" | "cardLiabilities" | "personalDebts"> & Partial<Pick<FinancialSummary, "receivables">>;
  notes?: KpiNotes;
  trend?: TrendPoint[];
  hasMoney: boolean;
  show: boolean;
  className?: string;
};

const tileClass =
  "flex min-h-11 flex-col justify-between gap-1 rounded-xl border bg-card px-3 py-2 shadow-card outline-none transition-colors duration-150 hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring";
const valueClass = "text-lg leading-none font-semibold tracking-tight wrap-anywhere";
const noteClass = "text-xs leading-snug text-muted-foreground";

const valueTone: Record<AttentionTone, string | undefined> = {
  destructive: "text-destructive",
  warning: "text-warning",
  neutral: undefined,
};

function toneOf(amount: number, note: KpiNote | undefined) {
  return amount > 0 && note ? valueTone[note.tone] : undefined;
}

export function MoneyKpis({ summary, notes, trend = [], hasMoney, show, className }: MoneyKpisProps) {
  if (!hasMoney) {
    return (
      <section aria-label="Money at a glance" className={className}>
        <Link href="/money?new=1" className={tileClass}>
          <span className="text-xs font-medium text-muted-foreground">Total money</span>
          <span className="text-sm font-semibold">Add a balance</span>
          <span className="text-xs text-muted-foreground">Bank, wallet, cash or investments</span>
        </Link>
      </section>
    );
  }

  const change = show ? trendChange(trend, 30) : undefined;
  const receivables = summary.receivables ?? 0;
  const cardsNote = summary.cardLiabilities > 0 ? notes?.cards : undefined;
  const debtsNote = summary.personalDebts > 0 ? notes?.debts : undefined;

  return (
    <section aria-label="Money at a glance" className={cn("grid grid-cols-2 gap-2 md:gap-3", className)}>
      <Link href="/money" className={cn(tileClass, "col-span-2")}>
        <span className="text-xs font-medium text-muted-foreground">Total money</span>
        <span className="flex items-center justify-between gap-3">
          <Amount value={summary.totalMoney} show={show} className={cn(valueClass, "min-w-0")} />
          {change && <Sparkline points={trend.map(({ value }, x) => ({ x, y: value }))} className="h-8 w-24 shrink-0" />}
        </span>
        {change && (
          <span className={noteClass}>
            {change.text && <span className="font-mono text-foreground tabular-nums">{change.text}</span>} {change.period}
          </span>
        )}
        {receivables > 0 && (
          <span className={noteClass}>
            + <Amount value={receivables} show={show} /> owed to you
          </span>
        )}
        {notes?.total && <span className={noteClass}>{notes.total}</span>}
      </Link>
      <Link href="/credit-cards" className={tileClass}>
        <span className="text-xs font-medium text-muted-foreground">Credit card dues</span>
        <Amount value={summary.cardLiabilities} show={show} className={cn(valueClass, toneOf(summary.cardLiabilities, cardsNote))} />
        {cardsNote && <span className={noteClass}>{cardsNote.text}</span>}
      </Link>
      <Link href="/money#money-owed" className={tileClass}>
        <span className="text-xs font-medium text-muted-foreground">Money you owe</span>
        <Amount value={summary.personalDebts} show={show} className={cn(valueClass, toneOf(summary.personalDebts, debtsNote))} />
        {debtsNote && <span className={noteClass}>{debtsNote.text}</span>}
      </Link>
    </section>
  );
}
