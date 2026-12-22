import { cn } from "@/lib/utils";
import { Count } from "@/components/common/count";

type FilterChipProps = React.ComponentProps<"button"> & { active: boolean; count?: number; tint?: string };

export function FilterChip({ active, count, tint, className, children, ...props }: FilterChipProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        "flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm whitespace-nowrap outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring md:h-8 md:px-3",
        active ? "border-primary bg-primary text-primary-foreground" : cn("bg-card text-muted-foreground hover:bg-muted hover:text-foreground", tint),
        className,
      )}
      {...props}
    >
      {children}
      {count !== undefined && (
        <Count tone={active ? "inherit" : "muted"} className={active ? "opacity-80" : undefined}>
          {count}
        </Count>
      )}
    </button>
  );
}
