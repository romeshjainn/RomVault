import { cn } from "@/lib/utils";

export type CategoryTagType = "asset" | "liability" | "info";

const tags: Record<CategoryTagType, { label: string; className: string }> = {
  asset: { label: "Counted in your total", className: "bg-muted text-muted-foreground" },
  liability: { label: "Money you owe", className: "bg-muted text-muted-foreground" },
  info: { label: "Details only", className: "bg-muted text-muted-foreground" },
};

export function CategoryTag({ type, className }: { type: CategoryTagType; className?: string }) {
  const { label, className: tone } = tags[type];
  return <span className={cn("shrink-0 rounded-full whitespace-nowrap px-2 py-0.5 text-xs font-medium", tone, className)}>{label}</span>;
}
