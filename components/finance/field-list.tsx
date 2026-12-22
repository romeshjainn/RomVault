import { cn } from "@/lib/utils";
import type { CustomField } from "@/lib/types";
import { CopyField } from "@/components/common/copy-field";

export type FieldSpec = {
  id: string;
  label: string;
  value?: string;
  display?: React.ReactNode;
  node?: React.ReactNode;
  mono?: boolean;
  copyable?: boolean;
  optional?: boolean;
};

export function isFilled(field: FieldSpec) {
  return field.node != null || Boolean(field.value);
}

export function missingDetailsLabel(fields: FieldSpec[]) {
  const names = fields.filter((field) => !isFilled(field)).map((field) => field.label.replace(/ \(.*\)$/, ""));
  if (names.length === 0) return undefined;
  const shown = names.slice(0, 3).join(", ");
  return `Add missing details (${shown}${names.length > 3 ? "…" : ""})`;
}

export function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-12 flex-col justify-center py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 min-w-0 text-sm font-medium">{children}</dd>
    </div>
  );
}

type FieldListProps = { fields: FieldSpec[]; columns?: 1 | 2; className?: string };

export function FieldList({ fields, columns = 1, className }: FieldListProps) {
  const shown = fields.filter((field) => !field.optional || isFilled(field));
  if (shown.length === 0) return null;

  return (
    <dl className={cn(columns === 2 ? "grid grid-cols-2 gap-x-4" : "divide-y", className)}>
      {shown.map((field) =>
        field.node != null ? (
          <FieldRow key={field.id} label={field.label}>
            {field.node}
          </FieldRow>
        ) : (
          <CopyField key={field.id} label={field.label} value={field.value} display={field.display} mono={field.mono} copyable={field.copyable} />
        )
      )}
    </dl>
  );
}

export function customFieldSpecs(fields: CustomField[]): FieldSpec[] {
  return fields.map((field) => ({ id: field.id, label: field.label, value: field.value }));
}
