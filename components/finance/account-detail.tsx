import { Info, Layers, LayoutDashboard, ListPlus, Lock, Pencil, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { STRIP_PANEL_ID, stripTabId } from "@/components/common/selectable-strip";
import { FieldList, type FieldSpec } from "@/components/finance/field-list";
import { ItemActionsMenu, type ItemAction } from "@/components/finance/item-actions-menu";
import { Section } from "@/components/finance/section";

export type AccountSectionId = "overview" | "information" | "custom" | "additional";

export type AccountSectionSpec = {
  id: AccountSectionId;
  title?: string;
  icon?: LucideIcon;
  meta?: React.ReactNode;
  fields?: FieldSpec[];
  columns?: 1 | 2;
  children?: React.ReactNode;
};

export const ACCOUNT_SECTION_ORDER: AccountSectionId[] = ["overview", "information", "custom", "additional"];

const defaults: Record<AccountSectionId, { title: string; icon: LucideIcon }> = {
  overview: { title: "Overview", icon: LayoutDashboard },
  information: { title: "Information", icon: Info },
  custom: { title: "Custom fields", icon: ListPlus },
  additional: { title: "Additional", icon: Layers },
};

type AccountDetailProps = {
  itemId: string;
  label: string;
  header?: React.ReactNode;
  sections: AccountSectionSpec[];
  footer?: React.ReactNode;
  className?: string;
};

function hasContent(section: AccountSectionSpec) {
  return section.children != null || (section.fields?.length ?? 0) > 0;
}

export function AccountDetail({ itemId, label, header, sections, footer, className }: AccountDetailProps) {
  const ordered = ACCOUNT_SECTION_ORDER.flatMap((id) => sections.filter((section) => section.id === id && hasContent(section)));

  return (
    <div
      id={STRIP_PANEL_ID}
      role="tabpanel"
      aria-labelledby={stripTabId(itemId)}
      className={cn("space-y-4 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200", className)}
    >
      <section aria-label={label} className="divide-y overflow-hidden rounded-xl border bg-card shadow-card">
        {header && <div className="px-4 py-4 md:px-5">{header}</div>}
        {ordered.map((section) => {
          const base = defaults[section.id];
          return (
            <Section key={section.id} title={section.title ?? base.title} icon={section.icon ?? base.icon} meta={section.meta}>
              {section.fields && <FieldList fields={section.fields} columns={section.columns} />}
              {section.children}
            </Section>
          );
        })}
        {footer}
      </section>
    </div>
  );
}

type AccountDetailHeaderProps = {
  leading: React.ReactNode;
  title: string;
  badge?: React.ReactNode;
  subtitle?: string;
  editLabel?: string;
  onEdit?: () => void;
  menuLabel?: string;
  menuActions?: ItemAction[];
};

export function AccountDetailHeader({ leading, title, badge, subtitle, editLabel = "Edit", onEdit, menuLabel, menuActions = [] }: AccountDetailHeaderProps) {
  return (
    <div className="flex items-center gap-3">
      {leading}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h2 className="line-clamp-2 text-base wrap-anywhere md:line-clamp-1 font-semibold tracking-tight">{title}</h2>
          {badge}
        </div>
        {subtitle && <p className="truncate text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      <div className="flex shrink-0">
        {onEdit && (
          <TooltipProvider delayDuration={200}>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" className="h-11 px-2.5 text-muted-foreground hover:text-foreground md:size-9 md:px-0" aria-label={editLabel} onClick={onEdit}>
                  <Pencil aria-hidden />
                  <span className="md:hidden">Edit</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent className="max-md:hidden">Edit</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
        <ItemActionsMenu label={menuLabel} actions={menuActions} />
      </div>
    </div>
  );
}

export function EncryptedNote() {
  return (
    <p className="flex items-center gap-1.5 bg-subtle px-4 py-2.5 text-xs text-muted-foreground md:px-5">
      <Lock className="size-3.5" aria-hidden />
      Encrypted in your vault
    </p>
  );
}
