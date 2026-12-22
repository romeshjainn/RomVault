"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { plural } from "@/lib/format";
import { dueReminders } from "@/lib/important-dates";
import { hidesSectionAdd, isActivePath, navItemByHref, sectionAddItem } from "@/lib/nav";
import { useVault } from "@/lib/vault-store";
import { useNow } from "@/components/important-dates/use-now";
import { QuickAddMenu } from "@/components/layout/quick-add-menu";
import { MobileNavSheet } from "@/components/layout/mobile-nav";

const tabs = [
  { label: "Home", href: "/", match: ["/"], icon: navItemByHref("/").icon },
  { label: "Documents", href: "/documents", match: ["/documents"], icon: navItemByHref("/documents").icon },
  { label: "Money", href: "/money", match: ["/money"], icon: navItemByHref("/money").icon },
  { label: "Passwords", href: "/passwords", match: ["/passwords"], icon: navItemByHref("/passwords").icon },
];

const tabClass =
  "flex min-h-14 w-full flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground outline-none transition-colors duration-150 focus-visible:bg-accent aria-[current=page]:font-semibold aria-[current=page]:text-foreground";

const SCROLL_TOP_THRESHOLD = 24;

const subscribeScroll = (onChange: () => void) => {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
};
const getAtTop = () => window.scrollY < SCROLL_TOP_THRESHOLD;
const getServerAtTop = () => true;

const addClass =
  "press flex h-14 min-w-14 items-center justify-center gap-2 rounded-full bg-primary text-primary-foreground shadow-popover outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

export function BottomTabBar() {
  const pathname = usePathname();
  const { reminders } = useVault();
  const due = dueReminders(reminders, useNow()).length;

  const renderTab = (tab: (typeof tabs)[number]) => {
    const active = tab.match.some((href) => isActivePath(pathname, href));
    const Icon = tab.icon;
    return (
      <li key={tab.href}>
        <Link href={tab.href} aria-current={active ? "page" : undefined} className={tabClass}>
          <span
            className={cn(
              "flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-150",
              active && "bg-primary/10 text-primary"
            )}
          >
            <Icon className="size-5" aria-hidden />
          </span>
          {tab.label}
        </Link>
      </li>
    );
  };

  const moreActive = !tabs.some((tab) => tab.match.some((href) => isActivePath(pathname, href)));
  const sectionAdd = sectionAddItem(pathname);
  const atTop = useSyncExternalStore(subscribeScroll, getAtTop, getServerAtTop);
  const extended = Boolean(sectionAdd) && atTop;
  const hideAdd = hidesSectionAdd(pathname);

  return (
    <>
    {!hideAdd && (
      <div data-mobile-add className="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 md:hidden">
        {sectionAdd ? (
          <Link
            href={sectionAdd.href}
            scroll={false}
            aria-label={extended ? undefined : sectionAdd.label}
            data-extended={extended || undefined}
            className={cn(addClass, extended && "max-w-[calc(100vw-2rem)] pr-5 pl-4")}
          >
            <Plus className="size-6 shrink-0" aria-hidden />
            {extended && <span className="truncate text-sm font-semibold">{sectionAdd.label}</span>}
          </Link>
        ) : (
          <QuickAddMenu side="top" align="end">
            <button type="button" aria-label="Add to Vault" className={addClass}>
              <Plus className="size-6" aria-hidden />
            </button>
          </QuickAddMenu>
        )}
      </div>
    )}
    <nav
      aria-label="Quick navigation"
      data-bottom-tab-bar
      className="fixed inset-x-0 bottom-0 z-30 border-t bg-card pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] md:hidden"
    >
      <ul className="grid grid-cols-5">
        {tabs.map(renderTab)}
        <li>
          <MobileNavSheet dueCount={due}>
            <button type="button" aria-label={due > 0 ? `More, ${plural(due, "reminder")} due` : undefined} className={cn(tabClass, moreActive && "font-semibold text-foreground")}>
              <span className={cn("relative flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-150", moreActive && "bg-primary/10 text-primary")}>
                <Menu className="size-5" aria-hidden />
                {due > 0 && (
                  <span
                    aria-hidden
                    className="absolute -top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-foreground px-1 text-xs leading-none font-semibold text-background tabular-nums ring-2 ring-card"
                  >
                    {due > 9 ? "9+" : due}
                  </span>
                )}
              </span>
              More
            </button>
          </MobileNavSheet>
        </li>
      </ul>
    </nav>
    </>
  );
}
