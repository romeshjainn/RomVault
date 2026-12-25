import { cn } from "@/lib/utils";
import type { CreditCard } from "@/lib/types";
import { amount, owedOf, utilizationOf, utilizationTone, utilizationToneClass } from "@/lib/credit-cards";
import { UtilizationMeter } from "@/components/credit-cards/utilization-meter";

type CardUtilizationListProps = { cards: CreditCard[]; show: boolean };

export function CardUtilizationList({ cards, show }: CardUtilizationListProps) {
  const rows = cards
    .filter((card) => card.creditLimit > 0)
    .map((card) => ({ card, used: utilizationOf(card) }))
    .sort((a, b) => b.used - a.used);
  if (rows.length < 2) return null;

  return (
    <div className="mt-3.5 border-t pt-3">
      <h3 className="text-xs text-muted-foreground">Used by card</h3>
      <ul className="mt-2 grid gap-x-6 gap-y-3 md:grid-cols-2">
        {rows.map(({ card, used }) => (
          <li key={card.id} className="min-w-0 space-y-1">
            <p className="flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate font-medium">{card.nickname}</span>
              <span className={cn("shrink-0 font-mono tabular-nums", utilizationToneClass[utilizationTone(used)])}>{Math.round(used)}%</span>
            </p>
            <UtilizationMeter value={used} label={`${card.nickname} share of limit used`} />
            <p className="text-xs text-muted-foreground">
              <span className="font-mono tabular-nums">{amount(owedOf(card), show)}</span> of{" "}
              <span className="font-mono tabular-nums">{amount(card.creditLimit, show)}</span>
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
