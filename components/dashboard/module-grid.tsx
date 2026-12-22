import Link from "next/link";
import { cn } from "@/lib/utils";
import type { NavItem } from "@/lib/nav";
import { resolvePinnedModules } from "@/lib/pinned-modules";
import { DashboardSection } from "@/components/dashboard/dashboard-section";

type ModuleGridProps = { counts: Record<string, number>; pinned?: string[]; className?: string };

const tileClass =
  "press group flex w-full flex-col items-center gap-1.5 rounded-xl p-1 text-center outline-none focus-visible:ring-2 focus-visible:ring-ring";
const iconClass =
  "relative flex size-14 items-center justify-center rounded-2xl shadow-card transition-transform duration-150 group-hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-y-0 md:size-16";
const labelClass = "line-clamp-2 text-xs leading-tight font-semibold md:text-sm";

function ModuleTile({ item, count }: { item: NavItem; count?: number }) {
  const Icon = item.icon;
  return (
    <Link href={item.href} aria-label={count === undefined ? item.label : `${item.label}, ${count}`} className={tileClass}>
      <span className={cn(iconClass, "bg-current/10 ring-1 ring-current/15 shadow-none", item.tint)}>
        <Icon className="size-6 md:size-7" strokeWidth={2} aria-hidden />
        {count !== undefined && count > 0 && (
          <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-muted px-1 text-xs font-semibold text-foreground tabular-nums ring-2 ring-background">
            {count}
          </span>
        )}
      </span>
      <span className={labelClass}>{item.label}</span>
    </Link>
  );
}

export function ModuleGrid({ counts, pinned, className }: ModuleGridProps) {
  const modules = resolvePinnedModules(pinned).rest;
  return (
    <DashboardSection title="Your vault" className={className}>
      <ul className="grid grid-cols-4 gap-x-2 gap-y-3 md:grid-cols-6 md:gap-y-4 lg:grid-cols-5 xl:grid-cols-6">
        {modules.map((item) => (
          <li key={item.href}>
            <ModuleTile item={item} count={counts[item.href]} />
          </li>
        ))}
      </ul>
    </DashboardSection>
  );
}
