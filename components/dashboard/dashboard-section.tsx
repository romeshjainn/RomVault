import { useId } from "react";
import { cn } from "@/lib/utils";

type DashboardSectionProps = {
  title: string;
  description?: string;
  count?: number;
  action?: React.ReactNode;
} & React.ComponentProps<"section">;

export function DashboardSection({ title, description, count, action, className, children, ...props }: DashboardSectionProps) {
  const id = useId();

  return (
    <section aria-labelledby={id} className={cn("space-y-3", className)} {...props}>
      <div className="flex min-h-8 items-center justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 id={id} className="shrink-0 text-base leading-tight font-semibold tracking-tight">
            {title}
          </h2>
          {count !== undefined && (
            <span className="shrink-0 self-center rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-foreground tabular-nums">{count}</span>
          )}
          {description && <p className="truncate text-xs font-medium text-muted-foreground">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export const dashboardLinkClass =
  "inline-flex h-11 shrink-0 items-center rounded-md px-2 text-sm font-semibold text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:h-8";
