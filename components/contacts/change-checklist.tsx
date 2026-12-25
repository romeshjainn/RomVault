import Link from "next/link";
import { ChevronRight, ListChecks } from "lucide-react";
import type { ContactKind } from "@/lib/types";
import type { ContactUsage } from "@/lib/selectors";
import { cn } from "@/lib/utils";
import { DetailAccordionSection } from "@/components/common/detail-accordion";

type ChangeChecklistProps = {
  kind: ContactKind;
  uses: ContactUsage[];
  checked: ReadonlySet<string>;
  onCheckedChange: (href: string, checked: boolean) => void;
  onNavigate: () => void;
};

export function ChangeChecklist({ kind, uses, checked, onCheckedChange, onNavigate }: ChangeChecklistProps) {
  const done = uses.filter((use) => checked.has(use.href)).length;

  return (
    <DetailAccordionSection
      value="change"
      title={kind === "phone" ? "Changing this number?" : "Changing this email?"}
      icon={ListChecks}
      meta={`${done} of ${uses.length} done`}
    >
      <p className="text-xs text-muted-foreground">Update each one, then tick it off. Ticks are not saved.</p>
      <ul className="mt-1 divide-y">
        {uses.map((use) => (
          <li key={use.href} className="flex items-center gap-1">
            <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center">
              <input
                type="checkbox"
                checked={checked.has(use.href)}
                onChange={(event) => onCheckedChange(use.href, event.target.checked)}
                aria-label={`${use.label} updated`}
                className="size-4 accent-primary"
              />
            </label>
            <Link
              href={use.href}
              onClick={onNavigate}
              className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-1 no-underline! outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className={cn("min-w-0 flex-1 truncate", checked.has(use.href) && "text-muted-foreground line-through")}>{use.label}</span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </DetailAccordionSection>
  );
}
