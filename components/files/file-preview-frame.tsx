"use client";

import { useState } from "react";
import Image from "next/image";
import { AlertCircle, FileX2, ImageOff, Loader2, Lock, RotateCw } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DocumentFile } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { PdfPages } from "@/components/files/pdf-pages";
import { TransferBar } from "@/components/files/transfer-bar";
import { transferLabel } from "@/components/files/transfer-label";
import type { FilePreview } from "@/components/files/use-file-preview";

type FilePreviewFrameProps = {
  file: DocumentFile;
  preview: FilePreview;
  className?: string;
};

type PanelProps = {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  title: string;
  description?: string;
  tone?: "muted" | "destructive";
  children?: React.ReactNode;
};

function Panel({ icon: Icon, title, description, tone = "muted", children }: PanelProps) {
  return (
    <div className="flex max-w-64 flex-col items-center px-4 text-center motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200">
      <span
        className={cn(
          "flex size-10 items-center justify-center rounded-lg border bg-card shadow-card",
          tone === "destructive" ? "text-destructive" : "text-muted-foreground",
        )}
      >
        <Icon className="size-5" aria-hidden />
      </span>
      <p className="mt-3 text-sm font-medium">{title}</p>
      {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      {children}
    </div>
  );
}

export function FilePreviewFrame({ file, preview, className }: FilePreviewFrameProps) {
  const { state, retry, stored, locked } = preview;
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);

  let content: React.ReactNode;
  if (!stored) {
    content = (
      <Panel icon={FileX2} title="File unavailable" description="This file isn't in your vault storage. Edit the item to attach it again." />
    );
  } else if (locked) {
    content = <Panel icon={Lock} title="Vault locked" description="Unlock your vault to view this file." />;
  } else if (state.status === "error") {
    content = (
      <Panel icon={AlertCircle} title="Couldn't open file" description={state.error.message} tone="destructive">
        {state.error.retryable && (
          <Button type="button" variant="outline" size="sm" className="mt-3 h-11 bg-card md:h-8" onClick={retry}>
            <RotateCw aria-hidden />
            Try again
          </Button>
        )}
      </Panel>
    );
  } else if (state.status === "ready") {
    if (brokenUrl === state.url) {
      content = <Panel icon={ImageOff} title="Preview failed" description="This file couldn't be previewed. You can still download it." />;
    } else if (!state.previewable) {
      content = <Panel icon={ImageOff} title="No preview for this format" description="Download it to open it on your device." />;
    } else if (state.kind === "pdf") {
      content = (
        <div className="flex size-full overflow-y-auto">
          <PdfPages blob={state.blob} name={file.name} className="h-fit" />
        </div>
      );
    } else {
      content = (
        <Image
          src={state.url}
          alt={file.name}
          fill
          unoptimized
          sizes="(min-width: 768px) 448px, 100vw"
          onError={() => setBrokenUrl(state.url)}
          className="object-contain p-3 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200"
        />
      );
    }
  } else {
    const progress = state.status === "loading" ? state.progress : null;
    content = (
      <div className="flex w-44 flex-col items-center text-center" role="status">
        <Loader2 className="size-5 text-muted-foreground motion-safe:animate-spin" aria-hidden />
        <p className="mt-3 font-mono text-xs text-muted-foreground tabular-nums">{transferLabel(progress)}</p>
        <TransferBar progress={progress} label={`Loading ${file.name}`} className="mt-2" />
      </div>
    );
  }

  return <div className={cn("relative flex size-full items-center justify-center", className)}>{content}</div>;
}
