import { Plus } from "lucide-react";

type SuggestionChipProps = { label: string; onClick: () => void };

export function SuggestionChip({ label, onClick }: SuggestionChipProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-11 items-center gap-1 rounded-md border border-dashed px-2 text-xs text-muted-foreground outline-none transition-colors duration-150 hover:border-solid hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:h-6"
    >
      <Plus className="size-3" aria-hidden />
      {label}
    </button>
  );
}
