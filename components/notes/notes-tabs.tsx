"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { Count } from "@/components/common/count";
import { dueReminders, IMPORTANT_DATES_HREF } from "@/lib/important-dates";
import { plural } from "@/lib/format";
import { useVault } from "@/lib/vault-store";
import { useNow } from "@/components/important-dates/use-now";

export function NotesTabs() {
  const pathname = usePathname();
  const { reminders } = useVault();
  const due = dueReminders(reminders, useNow()).length;
  const tabs = [
    { href: "/notes", label: "Notes", count: 0 },
    { href: IMPORTANT_DATES_HREF, label: "Bills & dates", count: due },
  ];

  return (
    <nav aria-label="Notes sections" className="flex gap-1 border-b">
      {tabs.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px flex h-11 items-center gap-2 rounded-t-md border-b-2 px-3 text-sm outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring",
              active ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {tab.label}
            {tab.count > 0 && (
              <Count variant="pill" tone="warning">
                <span aria-hidden>{tab.count}</span>
                <span className="sr-only">{plural(tab.count, "reminder")} due</span>
              </Count>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
