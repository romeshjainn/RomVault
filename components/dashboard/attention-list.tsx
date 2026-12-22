import Link from "next/link";
import { CircleCheck, CreditCard } from "lucide-react";
import { cn } from "@/lib/utils";
import { IMPORTANT_DATES_HREF } from "@/lib/important-dates";
import { Amount } from "@/components/money/amount";
import { DashboardSection, dashboardLinkClass } from "@/components/dashboard/dashboard-section";
import { ATTENTION_LIMIT, type AttentionItem, type AttentionTone } from "@/components/dashboard/attention-items";

type AttentionListProps = {
  items: AttentionItem[];
  show: boolean;
  billsDue?: boolean;
  className?: string;
};

const detailTone: Record<AttentionTone, string> = {
  destructive: "font-medium text-destructive",
  warning: "font-medium text-warning",
  neutral: "text-muted-foreground",
};

export function AttentionList({ items, show, billsDue = false, className }: AttentionListProps) {
  const visible = items.slice(0, ATTENTION_LIMIT);
  const hidden = items.length - visible.length;

  return (
    <DashboardSection
      id="home-attention"
      title="Needs attention"
      count={items.length > 0 ? items.length : undefined}
      description={hidden > 0 ? `${hidden} more not shown` : undefined}
      className={cn("scroll-mt-20", className)}
      action={
        <Link href={IMPORTANT_DATES_HREF} className={dashboardLinkClass}>
          See all
        </Link>
      }
    >
      {visible.length === 0 ? (
        <p className="flex min-h-14 items-center gap-2.5 rounded-xl border bg-card px-4 text-sm text-muted-foreground shadow-card">
          {billsDue ? <CreditCard className="size-5 shrink-0 text-cat-card" aria-hidden /> : <CircleCheck className="size-5 shrink-0 text-success" aria-hidden />}
          {billsDue ? "Only card bills need attention. They're listed below." : "All caught up"}
        </p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-card">
          {visible.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.key}>
                <Link
                  href={item.href}
                  className="flex min-h-14 items-center gap-3 px-3 py-2 outline-none transition-colors duration-150 hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                >
                  <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg bg-current/10", item.tint)}>
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm leading-tight font-medium">{item.title}</span>
                    <span className={cn("block truncate text-xs leading-snug", detailTone[item.tone])}>{item.detail}</span>
                  </span>
                  {item.amount !== undefined && <Amount value={item.amount} show={show} className="shrink-0 text-sm font-semibold" />}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </DashboardSection>
  );
}
