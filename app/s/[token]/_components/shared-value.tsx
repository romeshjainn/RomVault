"use client";

import { useState } from "react";
import { Check, Copy, Eye, EyeOff } from "lucide-react";
import { maskNumber } from "@/lib/format";
import { useCopy } from "@/lib/use-copy";
import { Button } from "@/components/ui/button";

type SharedValueProps = {
  label: string;
  value: string;
};

export function SharedValue({ label, value }: SharedValueProps) {
  const [revealed, setRevealed] = useState(false);
  const { copied, copy } = useCopy();

  return (
    <div className="rounded-xl border bg-subtle px-3.5 pt-3 pb-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="-mr-1.5 flex min-w-0 items-center gap-1">
        <span
          key={String(revealed)}
          className="min-w-0 flex-1 truncate font-mono text-base font-medium tracking-wide text-foreground tabular-nums motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200 md:text-lg"
        >
          {revealed ? value : maskNumber(value)}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 text-muted-foreground md:size-8"
          aria-label={revealed ? `Hide ${label}` : `Show ${label}`}
          aria-pressed={revealed}
          onClick={() => setRevealed((current) => !current)}
        >
          {revealed ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 text-muted-foreground md:size-8"
          aria-label={`Copy ${label}`}
          onClick={() => copy(value, label)}
        >
          {copied ? <Check className="text-success" aria-hidden /> : <Copy aria-hidden />}
        </Button>
      </div>
    </div>
  );
}
