import { ArrowRight } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import type { BalanceChange } from "@/lib/types";
import { Amount } from "@/components/money/amount";
import { Sparkline } from "@/components/finance/sparkline";

type BalanceHistoryProps = { history: BalanceChange[]; show: boolean };

function historyPoints(history: BalanceChange[]) {
  const changes = history.map(({ from, to, at }) => ({ from, x: Date.parse(at), y: to })).sort((a, b) => a.x - b.x);
  if (changes.length < 2) return [];
  const first = changes[0];
  const last = changes[changes.length - 1];
  const edge = (last.x - first.x) * 0.05;
  return [{ x: first.x - edge, y: first.from }, ...changes, { x: last.x + edge, y: last.y }];
}

export function BalanceHistory({ history, show }: BalanceHistoryProps) {
  return (
    <>
      {show && <Sparkline points={historyPoints(history)} className="mb-1 h-10 w-full" />}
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
