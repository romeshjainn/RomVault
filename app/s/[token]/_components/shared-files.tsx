"use client";

import { useState } from "react";
import Image from "next/image";
import { AlertCircle, Download, Expand, FileText, ImageIcon, Loader2, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SharedFile } from "@/lib/sharing/bundle";
import { FileViewerDialog } from "@/components/files/file-viewer-dialog";
import { PdfPages } from "@/components/files/pdf-pages";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export type SharedFileState = { state: "loading" } | { state: "ready"; url: string; blob: Blob } | { state: "error" };

type SharedFilesProps = {
  files: SharedFile[];
  states: Record<string, SharedFileState>;
  allowDownload: boolean;
  downloadingId: string | null;
  onDownload: (file: SharedFile, url: string) => void;
  onRetry: () => void;
};

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileMeta(file: SharedFile) {
  const kind = file.kind === "pdf" ? `PDF${file.pages ? ` · ${file.pages} ${file.pages === 1 ? "page" : "pages"}` : ""}` : "Image";
  return `${kind} · ${formatBytes(file.size)}`;
}

function Preview({ file, state, onRetry }: { file: SharedFile; state: SharedFileState; onRetry: () => void }) {
  const [broken, setBroken] = useState(false);

  if (state.state === "loading") {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3" role="status">
        <Skeleton className="h-40 w-32 sm:h-44 sm:w-36" />
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 motion-safe:animate-spin" aria-hidden />
          Decrypting {file.kind === "pdf" ? "PDF" : "image"}…
        </span>
      </div>
    );
  }

  if (state.state === "error") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <AlertCircle className="size-5 text-destructive" aria-hidden />
        <p className="text-sm text-muted-foreground">This file couldn&apos;t be loaded.</p>
        <Button variant="outline" className="h-11 bg-card md:h-8" onClick={onRetry}>
          <RefreshCw aria-hidden />
          Try again
        </Button>
        <p className="text-xs text-muted-foreground">Reloading counts as a view.</p>
      </div>
    );
  }

  if (file.kind === "pdf") {
    return (
      <div className="flex size-full overflow-y-auto">
        <PdfPages blob={state.blob} name={file.name} className="h-fit" />
      </div>
    );
  }

  if (broken) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
        <ImageIcon className="size-5 text-muted-foreground" aria-hidden />
        <p className="text-sm text-muted-foreground">This browser can&apos;t preview this image format.</p>
      </div>
    );
  }

  return (
    <Image
      src={state.url}
      alt={file.name}
      fill
      unoptimized
      sizes="(min-width: 768px) 672px, 100vw"
      className="object-contain p-3"
      onError={() => setBroken(true)}
    />
  );
}

export function SharedFiles({ files, states, allowDownload, downloadingId, onDownload, onRetry }: SharedFilesProps) {
  const [activeId, setActiveId] = useState(files[0]?.id);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const active = files.find((file) => file.id === activeId) ?? files[0];

  if (!active) {
    return (
      <div className="rounded-xl border border-dashed bg-subtle px-4 py-6 text-center">
        <p className="text-sm font-medium">No files attached</p>
        <p className="mt-0.5 text-xs text-muted-foreground">The sender shared the details only.</p>
      </div>
    );
  }

  const activeState = states[active.id] ?? { state: "loading" };
  const ActiveIcon = active.kind === "pdf" ? FileText : ImageIcon;

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className={cn("relative bg-subtle", active.kind === "pdf" && activeState.state === "ready" ? "h-96 md:h-128" : "h-64 sm:h-72")}>
        <Preview key={active.id} file={active} state={activeState} onRetry={onRetry} />
        {activeState.state === "ready" && (
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="absolute top-2.5 right-2.5 size-11 bg-card md:size-8"
            aria-label={`Open ${active.name} full screen`}
            onClick={() => setViewingId(active.id)}
          >
            <Expand aria-hidden />
          </Button>
        )}
      </div>
      <div className="flex items-center gap-3 border-t px-3.5 py-2.5">
        <ActiveIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{active.name}</p>
          <p className="text-xs text-muted-foreground tabular-nums">{fileMeta(active)}</p>
        </div>
        {allowDownload && (
          <Button
            variant="outline"
            className="h-11 shrink-0 bg-card md:h-8"
            disabled={activeState.state !== "ready" || downloadingId === active.id}
            onClick={() => activeState.state === "ready" && onDownload(active, activeState.url)}
          >
            {downloadingId === active.id ? <Loader2 className="motion-safe:animate-spin" aria-hidden /> : <Download aria-hidden />}
            Download
          </Button>
        )}
      </div>
      {files.length > 1 && (
        <ul className="flex gap-2 overflow-x-auto border-t px-3.5 py-2.5" aria-label="Files">
          {files.map((file) => {
            const Icon = file.kind === "pdf" ? FileText : ImageIcon;
            const selected = file.id === active.id;
            return (
              <li key={file.id} className="shrink-0">
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setActiveId(file.id)}
                  className={cn(
                    "flex min-h-11 max-w-48 items-center gap-2 rounded-lg border px-3 text-left text-xs outline-none transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/50 md:min-h-9",
                    selected ? "border-foreground/20 bg-muted text-foreground" : "bg-card text-muted-foreground hover:bg-muted/60",
                  )}
                >
                  <Icon className="size-4 shrink-0" aria-hidden />
                  <span className="truncate">{file.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <FileViewerDialog
        items={files}
        activeId={viewingId}
        onActiveChange={setViewingId}
        renderItem={(id) => {
          const file = files.find((item) => item.id === id);
          return file && <Preview key={id} file={file} state={states[id] ?? { state: "loading" }} onRetry={onRetry} />;
        }}
      />
    </div>
  );
}
