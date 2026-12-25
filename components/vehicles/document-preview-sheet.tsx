"use client";

import { useRef, useState } from "react";
import { Download, Expand, FileUp, Loader2, Pencil, Share2, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DocumentFile, VehicleDocument } from "@/lib/types";
import { formatDate, formatFileSize, getExpiryStatus, plural } from "@/lib/format";
import { documentKinds, renewalToneStyles } from "@/lib/vehicles";
import { Button } from "@/components/ui/button";
import { DetailOverlay } from "@/components/common/detail-overlay";
import { ATTACHMENT_ACCEPT } from "@/components/files/attachment-ref";
import { downloadActionFor } from "@/components/files/download-action";
import { FilePreviewFrame } from "@/components/files/file-preview-frame";
import { FileViewer } from "@/components/files/file-viewer";
import { TransferBar } from "@/components/files/transfer-bar";
import { transferLabel } from "@/components/files/transfer-label";
import { useFilePreview } from "@/components/files/use-file-preview";
import { useReplaceFile } from "@/components/files/use-replace-file";

type DocumentPreviewSheetProps = {
  document?: VehicleDocument;
  expiresOn?: string;
  open: boolean;
  itemId: string;
  deleting: boolean;
  onOpenChange: (open: boolean) => void;
  onReplaced: (document: VehicleDocument, file: DocumentFile) => void;
  onEdit: (document: VehicleDocument) => void;
  onShare: (document: VehicleDocument) => void;
  onDelete: (document: VehicleDocument) => void;
};

export function DocumentPreviewSheet({
  document,
  expiresOn,
  open,
  itemId,
  deleting,
  onOpenChange,
  onReplaced,
  onEdit,
  onShare,
  onDelete,
}: DocumentPreviewSheetProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const preview = useFilePreview(open ? document?.file : undefined);
  const replacer = useReplaceFile({
    itemId,
    onReplaced: (_previous, next) => {
      if (document) onReplaced(document, next);
    },
  });

  if (!document) return null;
  const kind = documentKinds[document.kind];
  const file = document.file;
  const download = downloadActionFor(file, preview);
  const replacing = replacer.state?.fileId === file.id;
  const expiry = getExpiryStatus(expiresOn);

  const meta = [
    { label: "Type", value: kind.label },
    { label: "File", value: file.name, mono: true },
    {
      label: "Size",
      value: [formatFileSize(file.sizeKb), file.pages && plural(file.pages, "page")].filter(Boolean).join(" · "),
      mono: true,
    },
    { label: "Added", value: formatDate(document.addedOn), mono: true },
    ...(expiresOn && expiry
      ? [{ label: "Valid till", value: expiry.tone === "valid" ? formatDate(expiresOn) : `${formatDate(expiresOn)} · ${expiry.label}`, mono: true, tone: expiry.tone }]
      : []),
  ];

  return (
    <DetailOverlay
      open={open}
      onOpenChange={onOpenChange}
      title={document.title}
      description={kind.label}
      footer={
        <>
          <Button
            variant="outline"
            className="h-11 flex-1 md:h-9"
            disabled={download.disabled}
            aria-label={download.busy ? download.label : undefined}
            onClick={download.run}
          >
            {download.busy ? <Loader2 className="motion-safe:animate-spin" aria-hidden /> : <Download aria-hidden />}
            Download
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept={ATTACHMENT_ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(event) => {
              const next = event.target.files?.[0];
              event.target.value = "";
              if (next) void replacer.start(file, next);
            }}
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label={replacing ? `Cancel replacing ${file.name}` : `Replace ${file.name}`}
            disabled={deleting || (replacing && !replacer.canCancel)}
            className="size-11 text-muted-foreground md:size-9"
            onClick={() => (replacing ? replacer.cancel() : inputRef.current?.click())}
          >
            {replacing ? <X aria-hidden /> : <FileUp aria-hidden />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Share ${document.title}`}
            disabled={deleting || replacing}
            className="size-11 text-muted-foreground md:size-9"
            onClick={() => onShare(document)}
          >
            <Share2 aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Edit details of ${document.title}`}
            disabled={deleting || replacing}
            className="size-11 text-muted-foreground md:size-9"
            onClick={() => onEdit(document)}
          >
            <Pencil aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Delete ${document.title}`}
            disabled={deleting || replacing}
            className="size-11 text-destructive hover:bg-destructive/10 hover:text-destructive md:size-9"
            onClick={() => onDelete(document)}
          >
            {deleting ? <Loader2 className="motion-safe:animate-spin" aria-hidden /> : <Trash2 aria-hidden />}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="overflow-hidden rounded-xl border bg-subtle">
          <div className={cn("relative flex items-center justify-center", file.kind === "pdf" ? "h-80" : "h-52 sm:h-60")}>
            <FilePreviewFrame key={file.id} file={file} preview={preview} />
            {preview.state.status === "ready" && preview.state.previewable && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="absolute top-2.5 right-2.5 size-11 bg-card md:size-8"
                aria-label={`Open ${file.name} full screen`}
                onClick={() => setViewingId(file.id)}
              >
                <Expand aria-hidden />
              </Button>
            )}
          </div>
          {replacing && (
            <div className="border-t bg-card px-3.5 py-2">
              <p className="font-mono text-xs text-muted-foreground tabular-nums" aria-live="polite">
                Replacing · {transferLabel(replacer.state?.progress ?? null)}
              </p>
              <TransferBar progress={replacer.state?.progress ?? null} label={`Replacing ${file.name}`} className="mt-1.5" />
            </div>
          )}
        </div>
        <dl className="divide-y">
          {meta.map((row) => (
            <div key={row.label} className="flex items-baseline justify-between gap-4 py-2.5">
              <dt className="shrink-0 text-sm text-muted-foreground">{row.label}</dt>
              <dd
                className={cn(
                  "min-w-0 truncate text-right text-sm",
                  row.mono && "font-mono tabular-nums",
                  "tone" in row && row.tone && row.tone !== "valid" && renewalToneStyles[row.tone].text,
                )}
              >{row.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <FileViewer files={[file]} activeId={open ? viewingId : null} onActiveChange={setViewingId} />
    </DetailOverlay>
  );
}
