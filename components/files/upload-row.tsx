"use client";

import { AlertCircle, Loader2, RotateCw, X } from "lucide-react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { TransferBar } from "@/components/files/transfer-bar";
import { transferLabel } from "@/components/files/transfer-label";
import type { UploadEntry } from "@/components/files/use-upload-queue";

const row = cva("flex min-w-0 items-center gap-3 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150", {
  variants: {
    variant: {
      tile: "rounded-lg border bg-card py-1.5 pr-1 pl-1.5",
      row: "min-h-14 px-4 py-3",
    },
  },
  defaultVariants: { variant: "tile" },
});

const chip = cva("flex shrink-0 items-center justify-center", {
  variants: {
    variant: {
      tile: "size-10 rounded-md bg-subtle",
      row: "size-9 rounded-lg bg-subtle",
    },
  },
  defaultVariants: { variant: "tile" },
});

type UploadRowProps = VariantProps<typeof row> & {
  entry: UploadEntry;
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
  onDismiss: (id: string) => void;
  className?: string;
};

export function UploadRow({ entry, variant, onCancel, onRetry, onDismiss, className }: UploadRowProps) {
  const failed = entry.status === "failed";
  const status = failed ? entry.message : entry.status === "queued" ? "Waiting…" : transferLabel(entry.progress);

  return (
    <div className={cn(row({ variant }), className)}>
      <span className={cn(chip({ variant }), failed ? "bg-destructive/10 text-destructive" : "text-muted-foreground")}>
        {failed ? (
          <AlertCircle className="size-4" aria-hidden />
        ) : (
          <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm">{entry.name}</p>
        <p
          role={failed ? "alert" : "status"}
          className={cn("truncate text-xs", failed ? "text-destructive" : "font-mono text-muted-foreground tabular-nums")}
        >
          {status}
        </p>
        {!failed && (
          <TransferBar progress={entry.progress} label={`Uploading ${entry.name}`} className="mt-1.5" />
        )}
      </div>
      {failed && entry.retryable && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 text-muted-foreground md:size-8"
          aria-label={`Retry uploading ${entry.name}`}
          onClick={() => onRetry(entry.id)}
        >
          <RotateCw aria-hidden />
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-11 shrink-0 text-muted-foreground md:size-8"
        aria-label={failed ? `Dismiss ${entry.name}` : `Cancel uploading ${entry.name}`}
        onClick={() => (failed ? onDismiss(entry.id) : onCancel(entry.id))}
      >
        <X aria-hidden />
      </Button>
    </div>
  );
}
