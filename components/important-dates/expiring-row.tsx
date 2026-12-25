import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { expiryTextClass, formatDate } from "@/lib/format";
import { KindIcon } from "@/components/important-dates/kind-icon";
import type { ExpiringItem } from "@/lib/selectors";

export function ExpiringRow({ item }: { item: ExpiringItem }) {
  return (
    <li>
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
}
