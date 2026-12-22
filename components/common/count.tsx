import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const countVariants = cva("font-mono text-xs tabular-nums", {
  variants: {
    variant: {
      inline: "",
      pill: "rounded-full px-1.5 leading-5",
      badge: "inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5",
    },
    tone: {
      muted: "text-muted-foreground",
      inherit: "",
      primary: "text-primary",
      warning: "text-warning",
    },
  },
  compoundVariants: [
    { variant: ["pill", "badge"], tone: "muted", className: "bg-muted" },
    { variant: ["pill", "badge"], tone: "primary", className: "bg-primary/10" },
    { variant: ["pill", "badge"], tone: "warning", className: "bg-warning/10" },
  ],
  defaultVariants: { variant: "inline", tone: "muted" },
});

type CountProps = React.ComponentProps<"span"> & VariantProps<typeof countVariants>;

export function Count({ variant, tone, className, ...props }: CountProps) {
  return <span className={cn(countVariants({ variant, tone }), className)} {...props} />;
}
