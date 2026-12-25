"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import type { CreditCard } from "@/lib/types";
import { cardEntry, getBalanceTrend, trendChange } from "@/lib/money";
import { CREDIT_LIMIT_MAX, amount, availableOf, utilizationOf } from "@/lib/credit-cards";
import { useToday } from "@/lib/use-today";
import { Sparkline } from "@/components/finance/sparkline";
import { UtilizationMeter } from "@/components/credit-cards/utilization-meter";
import { Amount } from "@/components/money/amount";
import { BalanceInput } from "@/components/money/balance-input";
import { useUpdateBalance } from "@/components/money/use-update-balance";

type CardUsageProps = { card: CreditCard; show: boolean };

export function CardUsage({ card, show }: CardUsageProps) {
  const { updateBalance } = useUpdateBalance();
  const [editing, setEditing] = useState(false);
  const entry = cardEntry(card);
  const hasLimit = card.creditLimit > 0;
  const used = utilizationOf(card);
  const today = useToday();
  const trend = getBalanceTrend([entry], today);
  const change = show ? trendChange(trend, 30) : undefined;

  return (
    <section aria-label={`${card.nickname} usage`} className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        {editing ? (
          <div className="flex flex-1 items-start gap-2">
            <BalanceInput
              id={`balance-${entry.id}`}
              label={`${card.nickname} amount owed`}
              value={entry.amount}
              max={CREDIT_LIMIT_MAX}
              show
              autoFocus
              onCommit={(value, edit) => updateBalance(entry, value, edit)}
              onClose={() => setEditing(false)}
              saveLabel="Save amount owed"
              className="max-w-56 flex-1"
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="group -mx-1.5 flex min-h-11 min-w-0 items-center gap-1.5 rounded-lg px-1.5 text-left text-sm outline-none transition-colors duration-150 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring md:min-h-9"
          >
            <Amount value={card.outstanding} show={show} surplus className="font-medium whitespace-nowrap" />
            {card.outstanding >= 0 && <span className="text-muted-foreground">used</span>}
            <span className="sr-only">, update amount owed</span>
            <Pencil className="size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground" aria-hidden />
          </button>
        )}
        {hasLimit && !editing && (
          <p className="text-sm whitespace-nowrap text-muted-foreground">
            <span className="font-mono tabular-nums">{amount(availableOf(card), show)}</span> available
          </p>
        )}
      </div>

      {hasLimit && (
        <UtilizationMeter value={used} label={`${card.nickname} credit used`} />
      )}

      {hasLimit && (
        <p className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <span>
            Credit limit <span className="font-mono tabular-nums">{amount(card.creditLimit, show)}</span>
          </span>
          <span>
            <span className="font-mono tabular-nums">{Math.round(used)}%</span> utilised
          </span>
        </p>
      )}

      {change && (
        <div className="pt-2">
          <Sparkline points={trend.map(({ value }, x) => ({ x, y: value }))} className="h-10 w-full text-cat-card" />
          <p className="mt-1 text-xs text-muted-foreground">
            Amount owed: {change.text && <span className="font-mono text-foreground tabular-nums">{change.text}</span>} {change.period}
          </p>
        </div>
      )}
    </section>
  );
}
