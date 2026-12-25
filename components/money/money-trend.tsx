"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { formatInr, formatShortDate } from "@/lib/format";
import { TREND_DAYS, trendChange, type TrendPoint } from "@/lib/money";
import { Amount } from "@/components/money/amount";
import { Sparkline } from "@/components/finance/sparkline";

type MoneyTrendProps = { points: TrendPoint[]; show: boolean; hasDues: boolean };

const KEY_STEPS: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -7, PageUp: 7, Home: -Infinity, End: Infinity };

export function MoneyTrend({ points, show, hasDues }: MoneyTrendProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const change = trendChange(points, TREND_DAYS);
  if (!show || !change) return null;

  const last = points.length - 1;
  const found = points.findIndex(({ date }) => date === selected);
  const index = found === -1 ? undefined : found;
  const current = points[index ?? last];
  const values = points.map(({ value }) => value);
  const select = (next: number) => setSelected(points[Math.max(0, Math.min(last, next))].date);

  function onPointer(event: PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    if (width > 0) select(Math.round(((event.clientX - left) / width) * last));
  }

  function onKeyDown(event: KeyboardEvent) {
    const step = KEY_STEPS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    select((index ?? last) + step);
  }

  return (
    <div className="mt-3 rounded-xl border bg-card px-3 py-2.5">
      <h3 className="text-xs text-muted-foreground">Total money over time</h3>
      <p className="mt-0.5 min-h-5 text-sm">
        {index === undefined ? (
          <>
            {change.text && <span className="font-mono font-medium tabular-nums">{change.text}</span>} <span className="text-muted-foreground">{change.period}</span>
          </>
        ) : (
          <>
            <Amount value={current.value} show className="font-medium" /> <span className="text-muted-foreground">on {formatShortDate(current.date)}</span>
          </>
        )}
      </p>
      <div
        role="slider"
        tabIndex={0}
        aria-label="Total money by day"
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={index ?? last}
        aria-valuetext={`${formatInr(current.value)} on ${formatShortDate(current.date)}`}
        onPointerDown={onPointer}
        onPointerMove={onPointer}
        onPointerLeave={(event) => event.pointerType === "mouse" && setSelected(null)}
        onBlur={() => setSelected(null)}
        onKeyDown={onKeyDown}
        className="mt-2 cursor-crosshair touch-pan-y rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Sparkline points={points.map(({ value }, x) => ({ x, y: value }))} selected={index} className="h-28 w-full" />
      </div>
      <div className="mt-1 flex justify-between gap-3 text-xs text-muted-foreground">
        <span className="font-mono tabular-nums">{formatShortDate(points[0].date)}</span>
        <span>Today</span>
      </div>
      <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t pt-2 text-xs">
        <div className="flex gap-1.5">
          <dt className="text-muted-foreground">Lowest</dt>
          <dd>
            <Amount value={Math.min(...values)} show />
          </dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="text-muted-foreground">Highest</dt>
          <dd>
            <Amount value={Math.max(...values)} show />
          </dd>
        </div>
      </dl>
      <p className="mt-1 text-xs text-muted-foreground">Based on your balance updates.{hasDues && " Your dues aren\u2019t subtracted here."}</p>
    </div>
  );
}
