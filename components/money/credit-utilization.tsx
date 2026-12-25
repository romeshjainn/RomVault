import Link from "next/link";
import { cn } from "@/lib/utils";
import type { CreditCard } from "@/lib/types";
import { creditUsage, utilizationHint, utilizationTone, utilizationToneClass } from "@/lib/credit-cards";
import { plural } from "@/lib/format";
import { UtilizationMeter } from "@/components/credit-cards/utilization-meter";
import { Amount } from "@/components/money/amount";

type CreditUtilizationProps = { cards: CreditCard[]; show: boolean };

export function CreditUtilization({ cards, show }: CreditUtilizationProps) {
  const { limit, used, available, percent, uncounted } = creditUsage(cards);
  const tone = utilizationTone(percent);

  if (cards.length === 0) return null;

  if (limit === 0) {
    return (
      <p className="mt-1 text-sm text-muted-foreground">
        <Link href="/credit-cards" className="rounded-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
          Add your card limits
        </Link>{" "}
        to see how much credit you&apos;re using.
      </p>
    );
  }

  const toneClass = utilizationToneClass[tone] ?? "text-success";
  const figures = [
    { label: "Used", value: used },
    { label: "Available", value: available },
    { label: "Total limit", value: limit },
  ];

  return (
    <div data-slot="credit-utilization" className="mt-2 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className={cn("flex items-baseline gap-1.5", toneClass)}>
          <span className="font-mono text-2xl font-semibold tabular-nums">{Math.round(percent)}%</span>
          <span className="text-sm font-medium">of your credit used</span>
        </p>
        <p className="text-xs text-muted-foreground">{utilizationHint[tone]}</p>
      </div>
      <UtilizationMeter value={percent} label="Credit used" />
      <dl className="grid gap-1 sm:grid-cols-3 sm:gap-2">
        {figures.map((figure, index) => (
          <div key={figure.label} className={cn("flex min-w-0 items-baseline justify-between gap-3 sm:block", index === 1 && "sm:text-center", index === 2 && "sm:text-right")}>
            <dt className="text-xs text-muted-foreground">{figure.label}</dt>
            <dd className="text-sm font-medium wrap-anywhere">
              <Amount value={figure.value} show={show} />
            </dd>
          </div>
        ))}
      </dl>
      {uncounted > 0 && <p className="text-xs text-muted-foreground">{plural(uncounted, "card")} without a limit not counted</p>}
    </div>
  );
}
