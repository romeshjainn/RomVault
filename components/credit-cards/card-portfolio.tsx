import { cn } from "@/lib/utils";
import type { CreditCard } from "@/lib/types";
import { getExpectedBills } from "@/lib/card-bills";
import { formatDayMonth, plural } from "@/lib/format";
import { utilizationTone, utilizationToneClass } from "@/lib/credit-cards";
import { cardPortfolio } from "@/components/credit-cards/card-status";
import { CardUtilizationList } from "@/components/credit-cards/card-utilization-list";
import { UtilizationMeter } from "@/components/credit-cards/utilization-meter";
import { Amount } from "@/components/money/amount";

type CardPortfolioProps = { cards: CreditCard[]; today: string; show: boolean };

export function CardPortfolio({ cards, today, show }: CardPortfolioProps) {
  const { dueThisCycle, overdue, open, nextDue, limit, percent, uncounted } = cardPortfolio(cards, today);
  const tone = utilizationTone(percent);
  const expected = getExpectedBills(cards, today).length;
  const nextDueText = nextDue ? `Next due ${formatDayMonth(nextDue)}` : open > overdue ? `${plural(open - overdue, "bill")} to check` : expected > 0 ? `${plural(expected, "bill")} to add` : undefined;

  return (
    <section aria-label="Credit card summary" className="rounded-xl border bg-card px-4 py-3.5 shadow-card md:px-5">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        <div className="min-w-0">
          <dt className="text-xs text-muted-foreground">Due this cycle</dt>
          <dd className="mt-0.5 text-base font-semibold wrap-anywhere">
            <Amount value={dueThisCycle} show={show} />
          </dd>
          {overdue > 0 && <dd className="text-xs font-medium text-destructive">{plural(overdue, "bill")} overdue</dd>}
          {(nextDueText || overdue === 0) && <dd className="text-xs text-muted-foreground">{nextDueText ?? "Nothing due"}</dd>}
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-muted-foreground">Total limit</dt>
          <dd className="mt-0.5 text-base font-semibold wrap-anywhere">
            {limit > 0 ? <Amount value={limit} show={show} /> : <span className="text-sm font-medium text-muted-foreground">Not added</span>}
          </dd>
          {uncounted > 0 && limit > 0 && <dd className="text-xs text-muted-foreground">{plural(uncounted, "card")} without a limit</dd>}
        </div>
        <div className="col-span-2 min-w-0 sm:col-span-1">
          <dt className="text-xs text-muted-foreground">Credit used</dt>
          {limit > 0 ? (
            <dd className="mt-0.5 space-y-1.5">
              <span className={cn("block font-mono text-base font-semibold tabular-nums", utilizationToneClass[tone])}>{Math.round(percent)}%</span>
              <UtilizationMeter value={percent} label="Credit used across your cards" />
            </dd>
          ) : (
            <dd className="mt-0.5 text-sm text-muted-foreground">Add card limits to see this</dd>
          )}
        </div>
      </dl>
      <CardUtilizationList cards={cards} show={show} />
    </section>
  );
}
