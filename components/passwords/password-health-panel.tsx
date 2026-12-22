import { ShieldCheck } from "lucide-react";
import type { HealthIssue, PasswordHealthReport } from "@/lib/password-health";
import { cn } from "@/lib/utils";
import { SectionHeading } from "@/components/common/section-heading";

type PasswordHealthPanelProps = {
  health: Pick<PasswordHealthReport, "weak" | "reused" | "old" | "attention">;
  score: number;
  label: string;
  active?: HealthIssue;
  onSelect: (issue: HealthIssue) => void;
};

const counters: { id: HealthIssue; label: string; tone: string }[] = [
  { id: "weak", label: "Weak", tone: "text-destructive" },
  { id: "reused", label: "Reused", tone: "text-warning" },
  { id: "old", label: "Older than a year", tone: "text-foreground" },
];

export function PasswordHealthPanel({ health, score, label, active, onSelect }: PasswordHealthPanelProps) {
  if (health.attention === 0) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <ShieldCheck className="size-4 shrink-0 text-success" aria-hidden />
        All passwords look healthy
      </p>
    );
  }

  return (
    <section aria-labelledby="password-health-title" className="rounded-xl border bg-card p-3 shadow-card md:flex md:items-center md:gap-6 md:p-4">
      <div className="flex items-baseline justify-between gap-3 px-1 md:block md:shrink-0 md:px-0">
        <SectionHeading id="password-health-title" className="text-sm">
          Password health
        </SectionHeading>
        <p className="text-sm text-muted-foreground">
          <span className="font-mono text-base font-semibold text-foreground tabular-nums">{score}</span>
          <span className="font-mono tabular-nums">/100</span> · {label}
        </p>
      </div>
      <div role="group" aria-label="Show logins with a problem" className="mt-3 grid grid-cols-3 gap-2 md:mt-0 md:flex md:flex-1 md:justify-end">
        {counters.map((counter) => {
          const count = health[counter.id];
          const pressed = active === counter.id;
          return (
            <button
              key={counter.id}
              type="button"
              aria-pressed={pressed}
              disabled={count === 0}
              onClick={() => onSelect(counter.id)}
              className={cn(
                "flex min-h-11 flex-col items-start justify-center rounded-lg border px-2.5 py-1.5 text-left outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 md:min-h-9 md:flex-row md:items-center md:gap-2 md:px-3",
                pressed ? "border-primary bg-muted" : "bg-background enabled:hover:bg-muted"
              )}
            >
              <span className={cn("font-mono text-base font-semibold tabular-nums md:text-sm", count > 0 ? counter.tone : "text-muted-foreground")}>{count}</span>
              <span className="text-xs/4 text-muted-foreground md:text-sm">{counter.label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
