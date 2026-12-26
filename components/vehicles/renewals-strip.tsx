import { cn } from "@/lib/utils";
import { daysUntil, formatDate } from "@/lib/format";
import { needsAttention, type Renewal } from "@/lib/vehicles";

type RenewalsStripProps = { renewals: Renewal[]; onEdit?: (key: Renewal["key"]) => void } & React.ComponentProps<"section">;

const shortLabel: Record<Renewal["key"], string> = { insurance: "Insurance", puc: "PUC", registration: "RC", service: "Service" };

const toneTile: Partial<Record<Renewal["tone"], string>> = {
  expired: "border-destructive/30 bg-destructive/8 text-destructive",
  urgent: "border-urgent/30 bg-urgent/8 text-urgent",
  soon: "border-warning/30 bg-warning/8 text-warning",
  upcoming: "border-info/30 bg-info/8 text-info",
};

function tileValue(renewal: Renewal) {
  if (renewal.tone === "exempt") return "Exempt";
  if (!renewal.date) return "Not added";
  if (!needsAttention(renewal)) return formatDate(renewal.date);
  const days = daysUntil(renewal.date);
  if (days < 0) return renewal.key === "service" ? "Overdue" : "Expired";
  return days === 0 ? "Today" : `${days}d left`;
}

export function RenewalsStrip({ renewals, onEdit, className, ...props }: RenewalsStripProps) {
  return (
    <section aria-labelledby="renewals-heading" className={cn("space-y-2.5", className)} {...props}>
      <h3 id="renewals-heading" className="text-base font-semibold">
        Renewals
      </h3>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {renewals.map((renewal) => {
          const Icon = renewal.icon;
          const due = needsAttention(renewal);
          const description = `${renewal.label}: ${renewal.status}${renewal.date ? `, ${formatDate(renewal.date)}` : ""}`;
          const body = (
            <>
              <span className="flex min-w-0 items-center gap-1">
                <Icon className={cn("size-3.5 shrink-0", !due && "text-muted-foreground")} aria-hidden />
                <span className={cn("truncate text-xs font-medium", !due && "text-foreground")}>
                  <span className="sm:hidden">{shortLabel[renewal.key]}</span>
                  <span className="max-sm:hidden">{renewal.label}</span>
                </span>
              </span>
              <span className={cn("block truncate font-mono text-[11px] tabular-nums sm:text-xs", !due && "text-muted-foreground")}>{tileValue(renewal)}</span>
            </>
          );
          const tileClass = cn(
            "flex min-h-14 w-full min-w-0 flex-col justify-center gap-0.5 rounded-xl border bg-card px-2 py-2 text-left sm:px-3",
            due && toneTile[renewal.tone]
          );
          return (
            <li key={renewal.key} data-tone={renewal.tone} className="min-w-0">
              {onEdit && renewal.tone !== "exempt" ? (
                <button
                  type="button"
                  onClick={() => onEdit(renewal.key)}
                  aria-label={`Update ${description}`}
                  className={cn(tileClass, "outline-none transition-colors duration-150 hover:border-foreground/15 focus-visible:ring-2 focus-visible:ring-ring")}
                >
                  {body}
                </button>
              ) : (
                <div role="group" aria-label={description} className={tileClass}>
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
