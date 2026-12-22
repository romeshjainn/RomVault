import { ArrowRight } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import type { BalanceChange } from "@/lib/types";
import { Amount } from "@/components/money/amount";

type BalanceHistoryProps = { history: BalanceChange[]; show: boolean };

export function BalanceHistory({ history, show }: BalanceHistoryProps) {
  const oldestFirst = [...history].reverse();
  const points = oldestFirst.length > 0 ? [oldestFirst[0].from, ...oldestFirst.map((change) => change.to)] : [];
  const low = Math.min(...points);
  const range = Math.max(...points) - low;
  const line = points.map((value, index) => `${(index / (points.length - 1)) * 100},${range ? 30 - ((value - low) / range) * 28 : 16}`).join(" ");

  return (
    <>
      {show && points.length >= 3 && (
        <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="mb-1 h-10 w-full text-cat-bank" aria-hidden>
          <polyline points={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
    <ul className="divide-y">
      {history.map((change, index) => (
        <li key={`${change.at}-${index}`} className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-0.5 py-2">
          <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-sm">
            <Amount value={change.from} show={show} className="text-muted-foreground" />
            <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-label="to" />
            <Amount value={change.to} show={show} className="font-medium" />
          </span>
          <span className="text-xs text-muted-foreground">{formatDateTime(change.at)}</span>
        </li>
      ))}
    </ul>
    </>
  );
}
