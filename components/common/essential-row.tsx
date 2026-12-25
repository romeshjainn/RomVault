import { Check, Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { essentialText, type EssentialField } from "@/components/common/essentials";
import { Button } from "@/components/ui/button";

type EssentialRowProps = {
  field: EssentialField;
  included: boolean;
  full: boolean;
  onIncludedChange: () => void;
  onFullChange: () => void;
};

export function EssentialRow({ field, included, full, onIncludedChange, onFullChange }: EssentialRowProps) {
  return (
    <li className="flex items-center gap-1 pr-1">
      <button
        type="button"
        role="checkbox"
        aria-checked={included}
        onClick={onIncludedChange}
        className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2 text-left outline-none transition-colors duration-150 hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <span
          aria-hidden
          className={cn(
            "flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors duration-150",
            included ? "border-primary bg-primary text-primary-foreground" : "bg-background"
          )}
        >
          {included && <Check className="size-3.5" />}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-xs text-muted-foreground">{field.label}</span>
          <span className={cn("text-sm font-medium wrap-anywhere", field.sensitive && "font-mono tabular-nums")}>{essentialText(field, full)}</span>
        </span>
      </button>
      {field.sensitive && (
        <Button
          variant="ghost"
          size="icon"
          aria-pressed={full}
          aria-label={full ? `Hide full number for ${field.label}` : `Show full number for ${field.label}`}
          onClick={onFullChange}
          className="size-11 shrink-0 text-muted-foreground md:size-8"
        >
          {full ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
        </Button>
      )}
    </li>
  );
}
