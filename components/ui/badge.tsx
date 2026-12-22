import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-4xl border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a]:hover:bg-primary/80",
        secondary:
          "bg-secondary text-secondary-foreground [a]:hover:bg-secondary/80",
        destructive:
          "bg-destructive/10 text-destructive focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:focus-visible:ring-destructive/40 [a]:hover:bg-destructive/20",
        outline:
          "border-border text-foreground [a]:hover:bg-muted [a]:hover:text-muted-foreground",
        ghost:
          "hover:bg-muted hover:text-muted-foreground dark:hover:bg-muted/50",
        link: "text-primary underline-offset-4 hover:underline",
      },
      tone: {
        success: "",
        warning: "",
        info: "",
        danger: "",
        neutral: "",
      },
      emphasis: {
        soft: "",
        solid: "",
      },
    },
    compoundVariants: [
      { tone: "success", emphasis: "soft", className: "bg-success/10 text-success" },
      { tone: "warning", emphasis: "soft", className: "bg-warning/10 text-warning" },
      { tone: "info", emphasis: "soft", className: "bg-info/10 text-info" },
      { tone: "danger", emphasis: "soft", className: "bg-destructive/10 text-destructive" },
      { tone: "neutral", emphasis: "soft", className: "bg-muted text-muted-foreground" },
      { tone: "success", emphasis: "solid", className: "bg-success text-success-foreground" },
      { tone: "warning", emphasis: "solid", className: "bg-warning text-warning-foreground" },
      { tone: "info", emphasis: "solid", className: "bg-info text-info-foreground" },
      { tone: "danger", emphasis: "solid", className: "bg-destructive text-background" },
      { tone: "neutral", emphasis: "solid", className: "bg-foreground text-background" },
    ],
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  tone,
  emphasis = "soft",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant, tone, emphasis: tone ? emphasis : undefined }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
