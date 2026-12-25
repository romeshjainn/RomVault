import type { LucideIcon } from "lucide-react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Amount } from "@/components/money/amount";
import { CategoryTag, type CategoryTagType } from "@/components/money/category-tag";

export type MoneyPanelToggle = { open: boolean; onOpenChange: (open: boolean) => void };

type MoneyPanelProps = MoneyPanelToggle & {
  id: string;
  label: string;
  icon: LucideIcon;
  tint: string;
  summary: string;
  total?: number;
  show: boolean;
  tag: CategoryTagType;
  action?: React.ReactNode;
  children: React.ReactNode;
};

export function MoneyPanel({ id, label, icon: Icon, tint, summary, total, show, tag, action, open, onOpenChange, children }: MoneyPanelProps) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-20 overflow-hidden rounded-xl border bg-card shadow-card">
      <div className="relative flex min-h-14 items-center gap-3 px-4 py-2 transition-colors duration-150 hover:bg-accent/40 md:px-5">
        <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg bg-current/10", tint)}>
          <Icon className="size-4" aria-hidden />
        </span>
        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
          <div>
            <h2 id={`${id}-heading`} className="text-sm leading-tight font-semibold tracking-tight whitespace-nowrap">
              <button
                type="button"
                aria-expanded={open}
                aria-controls={`${id}-panel`}
                onClick={() => onOpenChange(!open)}
                className="text-left outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
              >
                {label}
              </button>
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">{summary}</p>
          </div>
          {total !== undefined && <Amount value={total} show={show} className="text-sm font-semibold whitespace-nowrap" />}
        </div>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
      </div>
      <div id={`${id}-panel`} hidden={!open}>
        {children}
        <div className="flex min-h-12 items-center justify-between gap-3 border-t py-1 pr-2 pl-4 md:pl-5">
          <CategoryTag type={tag} />
          {action}
        </div>
      </div>
    </section>
  );
}
