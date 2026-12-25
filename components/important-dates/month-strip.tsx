import { cn } from "@/lib/utils";
import { formatDate, plural } from "@/lib/format";
import type { DayKind, dayStrip } from "@/lib/important-dates";
import { Button } from "@/components/ui/button";

type MonthStripProps = {
  days: ReturnType<typeof dayStrip>;
  selected: string | null;
  onSelect: (date: string | null) => void;
};

const dots: Record<DayKind, string> = {
  bill: "bg-cat-bill",
  birthday: "bg-cat-contact",
  date: "bg-cat-identity",
  expiry: "bg-cat-card",
};

const labels: Record<DayKind, string> = { bill: "Bills", birthday: "Birthdays", date: "Dates", expiry: "Expiring" };

const weekday = (date: string) => new Intl.DateTimeFormat("en-IN", { weekday: "narrow" }).format(new Date(`${date}T00:00:00`));

export function MonthStrip({ days, selected, onSelect }: MonthStripProps) {
  const kinds = (Object.keys(labels) as DayKind[]).filter((kind) => days.some((day) => day.kinds.includes(kind)));

  return (
    <div className="rounded-xl border bg-card p-2 shadow-card">
      <div role="group" aria-label="Next 30 days" className="flex gap-1 overflow-x-auto overscroll-x-contain">
        {days.map((day) => (
          <button
            key={day.date}
            type="button"
            disabled={day.count === 0 && selected !== day.date}
            aria-pressed={selected === day.date}
            aria-label={`${formatDate(day.date)}, ${day.count === 0 ? "nothing due" : plural(day.count, "item")}`}
            onClick={() => onSelect(selected === day.date ? null : day.date)}
            className={cn(
              "flex min-h-14 w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg outline-none transition-colors duration-150 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:text-muted-foreground disabled:hover:bg-transparent",
              selected === day.date && "bg-primary/10 text-primary"
            )}
          >
            <span aria-hidden className="text-xs text-muted-foreground">
              {weekday(day.date)}
            </span>
            <span aria-hidden className="font-mono text-sm font-medium tabular-nums">
              {Number(day.date.slice(8))}
            </span>
            <span aria-hidden className="flex h-1.5 gap-0.5">
              {day.kinds.map((kind) => (
                <span key={kind} className={cn("size-1.5 rounded-full", dots[kind])} />
              ))}
            </span>
          </button>
        ))}
      </div>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 px-1">
        <ul className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
          {kinds.map((kind) => (
            <li key={kind} className="flex items-center gap-1.5">
              <span aria-hidden className={cn("size-1.5 rounded-full", dots[kind])} />
              {labels[kind]}
            </li>
          ))}
        </ul>
        {selected && (
          <Button variant="ghost" className="ml-auto h-11 px-2 md:h-9" onClick={() => onSelect(null)}>
            Show all days
          </Button>
        )}
      </div>
    </div>
  );
}
