import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { expiryTextClass, formatDate } from "@/lib/format";
import { KindIcon } from "@/components/important-dates/kind-icon";
import type { ExpiringItem } from "@/lib/selectors";

export const EXPIRING_ANCHOR = "expiring";

export function ExpiringSection({ items }: { items: ExpiringItem[] }) {
  if (items.length === 0) return null;
  const expired = items.some((item) => item.status.tone === "expired");

  return (
    <section id={EXPIRING_ANCHOR} aria-labelledby="expiring-heading" className="scroll-mt-20 space-y-2.5">
      <h3 id="expiring-heading" className="flex items-center gap-2 py-1.5 text-sm font-semibold">
        Expiring soon
        <span className="font-mono text-xs font-normal text-muted-foreground tabular-nums">{items.length}</span>
      </h3>
      <ul className={cn("list-in divide-y rounded-xl border bg-card shadow-card", expired && "border-destructive/30")}>
        {items.map((item) => {
          return (
            <li key={item.id}>
              <Link
                href={item.href}
                className="flex min-h-15 items-center gap-3 rounded-lg px-3 py-2 outline-none transition-colors duration-150 hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <KindIcon icon={item.icon} tint="text-cat-document" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">{item.title}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {item.subtitle}, {formatDate(item.date)}
                  </span>
                </span>
                <span className={cn("shrink-0 text-xs font-semibold", expiryTextClass[item.status.tone])}>{item.status.label}</span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
