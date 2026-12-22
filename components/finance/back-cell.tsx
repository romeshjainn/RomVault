"use client";

import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCopy } from "@/lib/use-copy";

const cell = "flex min-h-11 min-w-0 items-center justify-between gap-1 rounded-lg bg-face-foreground/10 px-2 py-1 text-left @[17rem]:px-2.5";

type BackCellProps = { label: string; value: string; display?: string; className?: string };

export function BackCell({ label, value, display, className }: BackCellProps) {
  const { copied, copy } = useCopy();

  if (!value) {
    return (
      <div className={cn(cell, className)}>
        <span className="min-w-0">
          <span className="block text-xs">{label}</span>
          <span className="block truncate text-sm text-face-foreground/80">
            <span aria-hidden>—</span>
            <span className="sr-only">Not saved</span>
          </span>
        </span>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => copy(value, label)}
      className={cn(
        cell,
        "outline-none transition-[background-color,scale] duration-150 hover:bg-face-foreground/16 focus-visible:ring-3 focus-visible:ring-face-foreground/60 active:scale-[0.97] motion-reduce:transition-none",
        className
      )}
    >
      <span className="min-w-0">
        <span className="block text-xs">
          <span className="sr-only">Copy </span>
          {label}
        </span>
        <span className="block truncate font-mono text-sm font-medium tabular-nums @[19rem]:tracking-wide">{display ?? value}</span>
      </span>
      {copied ? <Check className="size-3.5 shrink-0" aria-hidden /> : <Copy className="size-3.5 shrink-0 text-face-foreground/75" aria-hidden />}
    </button>
  );
}
