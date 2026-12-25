"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { getCounts } from "@/lib/selectors";
import { useVault } from "@/lib/vault-store";
import { IMPORTANT_DATES_HREF } from "@/lib/important-dates";
import { plural } from "@/lib/format";
import { isActivePath, navGroups, settingsItem, type NavGroup, type NavItem } from "@/lib/nav";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type SidebarNavProps = {
  onNavigate?: () => void;
  collapsed?: boolean;
  dueCount?: number;
} & React.ComponentProps<"nav">;

function withBillsFirst(group: NavGroup): NavGroup {
  const bills = group.items.filter((item) => item.href === IMPORTANT_DATES_HREF);
  return bills.length === 0 ? group : { ...group, items: [...bills, ...group.items.filter((item) => item.href !== IMPORTANT_DATES_HREF)] };
}

export function SidebarNav({ onNavigate, collapsed = false, dueCount, className, ...props }: SidebarNavProps) {
  const pathname = usePathname();
  const state = useVault();
  const counts: Record<string, number> = { ...getCounts(state), "/money": state.holdings.length };
  const groups = dueCount === undefined ? navGroups : navGroups.map(withBillsFirst);

  const renderLink = (item: NavItem) => {
    const active = isActivePath(pathname, item.href);
    const Icon = item.icon;
    const count = counts[item.href];
    const due = item.href === IMPORTANT_DATES_HREF ? (dueCount ?? 0) : 0;
    const link = (
      <Link
        href={item.href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        aria-label={collapsed ? item.label : undefined}
        className={cn(
          "group/item relative flex min-h-11 items-center gap-2.5 rounded-lg px-2 text-sm font-medium text-sidebar-foreground/75 outline-none transition-[background-color,color] duration-150 motion-reduce:transition-none",
          "before:absolute before:top-1/2 before:left-0 before:h-4 before:w-0.5 before:-translate-y-1/2 before:rounded-full before:bg-sidebar-primary before:opacity-0 before:transition-opacity before:duration-150",
          "hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring",
          "aria-[current=page]:bg-sidebar-accent aria-[current=page]:text-sidebar-accent-foreground aria-[current=page]:before:opacity-100",
          "lg:min-h-8 lg:gap-2 lg:px-1.5",
          collapsed && "lg:size-9 lg:justify-center lg:px-0"
        )}
      >
        <span
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-md transition-colors duration-150 group-aria-[current=page]/item:bg-current/10",
            item.tint
          )}
        >
          <Icon
            className="size-4 text-muted-foreground transition-colors duration-150 group-hover/item:text-current group-aria-[current=page]/item:text-current"
            aria-hidden
          />
        </span>
        {!collapsed && (
          <>
            <span className="flex-1 truncate">{item.label}</span>
            {due > 0 && (
              <span className="rounded-full bg-warning/10 px-1.5 font-mono text-xs leading-5 text-warning tabular-nums">
                <span aria-hidden>{due} due</span>
                <span className="sr-only">{plural(due, "reminder")} due</span>
              </span>
            )}
            {due === 0 && count !== undefined && (
              <span className="rounded-md px-1.5 font-mono text-xs leading-5 text-muted-foreground tabular-nums transition-colors duration-150 group-aria-[current=page]/item:bg-sidebar-primary/10 group-aria-[current=page]/item:text-sidebar-primary">
                {count}
              </span>
            )}
          </>
        )}
      </Link>
    );

    return (
      <li key={item.href} className={cn(collapsed && "lg:flex lg:justify-center")}>
        {collapsed ? (
          <Tooltip>
            <TooltipTrigger asChild>{link}</TooltipTrigger>
            <TooltipContent side="right" sideOffset={10}>
              {item.label}
              {count !== undefined && <span className="font-mono tabular-nums opacity-60">{count}</span>}
            </TooltipContent>
          </Tooltip>
        ) : (
          link
        )}
      </li>
    );
  };

  return (
    <nav aria-label="Main" className={cn("flex flex-col gap-1.5 lg:gap-3", className)} {...props}>
      {groups.map((group, index) => (
        <div key={group.label} className="flex flex-col lg:gap-0.5">
          {collapsed ? (
            <>
              <span className="sr-only">{group.label}</span>
              {index > 0 && <span aria-hidden className="mx-auto mb-1 h-px w-5 bg-sidebar-border" />}
            </>
          ) : (
            <p className="px-2 pb-0.5 text-xs font-medium text-muted-foreground lg:px-1.5">{group.label}</p>
          )}
          <ul className="flex flex-col lg:gap-0.5">{group.items.map(renderLink)}</ul>
        </div>
      ))}
      <ul className="mt-auto flex flex-col border-t border-sidebar-border pt-1.5 lg:pt-2 lg:gap-0.5">
        {renderLink(settingsItem)}
      </ul>
    </nav>
  );
}
