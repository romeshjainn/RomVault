"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { maskNumber } from "@/lib/format";
import { useAutoHide } from "@/lib/use-auto-hide";
import { useCopy } from "@/lib/use-copy";
import { Button } from "@/components/ui/button";
import { usePrivacyMask } from "@/components/common/use-privacy-mask";

const valueVariants = cva("min-w-0 flex-1 truncate font-mono tabular-nums tracking-wide text-foreground", {
  variants: {
    size: {
      default: "text-sm",
      lg: "text-base font-medium md:text-lg",
    },
  },
  defaultVariants: { size: "default" },
});

type MaskedValueProps = {
  value: string;
  label: string;
  sensitive?: boolean;
  requireReveal?: boolean;
  mask?: (value: string) => string;
  reveal?: () => Promise<string | null | undefined>;
} & VariantProps<typeof valueVariants> &
  React.ComponentProps<"div">;

export function MaskedValue({ value, label, sensitive = true, requireReveal = false, mask = maskNumber, reveal, size, className, ...props }: MaskedValueProps) {
  const [privacy] = usePrivacyMask();
  const [revealed, setRevealed] = useState(false);
  const [plain, setPlain] = useState<string | null>(null);
  const { copied, copy } = useCopy();
  const hideable = sensitive && (requireReveal || privacy);
  const masked = hideable && !revealed;
  const hide = () => {
    setRevealed(false);
    setPlain(null);
  };
  useAutoHide(hideable && revealed, hide);

  useEffect(() => {
    if (hideable || !reveal) return;
    let active = true;
    reveal().then(
      (full) => active && setPlain(full ?? null),
      () => undefined
    );
    return () => {
      active = false;
      setPlain(null);
    };
  }, [hideable, reveal, value]);

  const withFull = (apply: (full: string) => void) => {
    if (!reveal) return apply(value);
    reveal().then(
      (full) => apply(full ?? value),
      () => toast.error(`Couldn't open the ${label}`, { description: "Unlock your vault and try again." })
    );
  };

  const toggle = () => {
    if (revealed) return hide();
    withFull((full) => {
      if (document.visibilityState === "hidden") return;
      setPlain(full);
      setRevealed(true);
    });
  };

  return (
    <div className={cn("flex min-w-0 items-center gap-1", className)} {...props}>
      <span key={String(masked)} className={cn(valueVariants({ size }), "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200")}>
        {masked ? mask(value) : (plain ?? value)}
      </span>
      {hideable && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 text-muted-foreground md:size-8"
          aria-label={revealed ? `Hide ${label}` : `Show ${label}`}
          aria-pressed={revealed}
          onClick={toggle}
        >
          {revealed ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-11 shrink-0 text-muted-foreground md:size-8"
        aria-label={`Copy ${label}`}
        onClick={() => withFull((full) => copy(full, label))}
      >
        {copied ? <Check className="text-success" aria-hidden /> : <Copy aria-hidden />}
      </Button>
    </div>
  );
}
