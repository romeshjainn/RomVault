import type { LucideIcon } from "lucide-react";
import { entriesTotal, type MoneyEntry } from "@/lib/money";
import type { CategoryTagType } from "@/components/money/category-tag";
import { MoneyPanel, type MoneyPanelToggle } from "@/components/money/money-panel";
import { MoneyRow } from "@/components/money/money-row";

type MoneySectionProps = MoneyPanelToggle & {
  id: string;
  label: string;
  icon: LucideIcon;
  tint: string;
  summary: string;
  entries: MoneyEntry[];
  emptyText: string;
  show: boolean;
  onEdit?: (entry: MoneyEntry) => void;
  onDelete?: (entry: MoneyEntry) => void;
  onOpen?: (entry: MoneyEntry) => void;
  tag: CategoryTagType;
  footer?: React.ReactNode;
  action?: React.ReactNode;
};

export function MoneySection({ entries, emptyText, show, onEdit, onDelete, onOpen, footer, ...panel }: MoneySectionProps) {
  return (
    <MoneyPanel {...panel} show={show} total={entries.length > 0 ? entriesTotal(entries) : undefined}>
      {entries.length > 0 ? (
        <ul className="divide-y border-t">
          {entries.map((entry) => (
            <MoneyRow key={entry.id} entry={entry} show={show} onEdit={onEdit} onDelete={onDelete} onOpen={onOpen} />
          ))}
        </ul>
      ) : (
        <p className="border-t px-4 py-4 text-sm text-muted-foreground md:px-5">{emptyText}</p>
      )}
      {footer}
    </MoneyPanel>
  );
}
