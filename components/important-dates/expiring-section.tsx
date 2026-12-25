"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ExpiringRow } from "@/components/important-dates/expiring-row";
import type { ExpiringItem } from "@/lib/selectors";

export const EXPIRING_ANCHOR = "expiring";

const monthLabel = (month: string) => new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" }).format(new Date(`${month}-01T00:00:00`));

export function ExpiringSection({ items, timeline = [] }: { items: ExpiringItem[]; timeline?: ExpiringItem[] }) {
  const [wholeYear, setWholeYear] = useState(false);
  if (items.length === 0 && timeline.length === 0) return null;
  const year = wholeYear && timeline.length > 0;
  const shown = year ? timeline : items;
  const expired = !year && items.some((item) => item.status.tone === "expired");
  const months = [...new Set(timeline.map((item) => item.date.slice(0, 7)))];

  return (
    <section id={EXPIRING_ANCHOR} aria-labelledby="expiring-heading" className="scroll-mt-20 space-y-2.5">
      <div className="flex min-h-11 items-center justify-between gap-3 md:min-h-9">
        <h3 id="expiring-heading" className="flex items-center gap-2 text-sm font-semibold">
          {year ? "Next 12 months" : "Expiring soon"}
          <span className="font-mono text-xs font-normal text-muted-foreground tabular-nums">{shown.length}</span>
        </h3>
        {timeline.length > 0 && (
          <Button variant="ghost" className="h-11 px-2 text-muted-foreground md:h-9" onClick={() => setWholeYear(!year)}>
            {year ? "Show expiring soon" : "Show next 12 months"}
          </Button>
        )}
      </div>
      {year ? (
        months.map((month) => (
          <div key={month} className="space-y-1.5">
            <h4 className="text-xs font-medium text-muted-foreground">{monthLabel(month)}</h4>
            <ul className="divide-y rounded-xl border bg-card shadow-card">
              {timeline
                .filter((item) => item.date.startsWith(month))
                .map((item) => (
                  <ExpiringRow key={item.id} item={item} />
                ))}
            </ul>
          </div>
        ))
      ) : items.length === 0 ? (
        <p className="rounded-xl border bg-card px-4 py-4 text-sm text-muted-foreground shadow-card">Nothing expiring soon.</p>
      ) : (
        <ul className={cn("list-in divide-y rounded-xl border bg-card shadow-card", expired && "border-destructive/30")}>
          {items.map((item) => (
            <ExpiringRow key={item.id} item={item} />
          ))}
        </ul>
      )}
    </section>
  );
}
