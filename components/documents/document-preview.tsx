"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Expand, FileText, FileUp, ImageIcon, Loader2, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { DocumentFile, VaultDocument } from "@/lib/types";
import { formatFileSize, nowIso } from "@/lib/format";
import { useVault } from "@/lib/vault-store";
import { Button } from "@/components/ui/button";
import { ConfirmDeleteDialog } from "@/components/common/confirm-delete-dialog";
import { ATTACHMENT_ACCEPT } from "@/components/files/attachment-ref";
import { downloadActionFor } from "@/components/files/download-action";
import { fileErrorMessage } from "@/components/files/file-errors";
import { OfflineFileToggle } from "@/components/files/offline-file-toggle";
import { FilePreviewFrame } from "@/components/files/file-preview-frame";
import { FileThumbnail } from "@/components/files/file-thumbnail";
import { FileViewer } from "@/components/files/file-viewer";
import { TransferBar } from "@/components/files/transfer-bar";
import { transferLabel } from "@/components/files/transfer-label";
import { useAttachmentActions } from "@/components/files/use-attachment-actions";
import { useFilePreview } from "@/components/files/use-file-preview";
import { useReplaceFile } from "@/components/files/use-replace-file";

type DocumentPreviewProps = {
  files: DocumentFile[];
  empty: React.ReactNode;
};

function fileMeta(file: DocumentFile) {
  const kind = file.kind === "pdf" ? `PDF${file.pages ? ` · ${file.pages} ${file.pages === 1 ? "page" : "pages"}` : ""}` : "Image";
  return `${kind} · ${formatFileSize(file.sizeKb)}`;
}

export function DocumentPreview({ files, empty }: DocumentPreviewProps) {
  const { documents, actions } = useVault();
  const { remove } = useAttachmentActions();
  const [activeId, setActiveId] = useState(files[0]?.id);
  const [pendingDelete, setPendingDelete] = useState<DocumentFile>();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string>();
  const [viewingId, setViewingId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const documentsRef = useRef(documents);
  const active = files.find((file) => file.id === activeId) ?? files[0];
  const owner = active ? documents.find((doc) => doc.files.some((file) => file.id === active.id)) : undefined;
  const preview = useFilePreview(active);

  useEffect(() => {
    documentsRef.current = documents;
  }, [documents]);

  function ownerOf(fileId: string | undefined) {
    if (!fileId) return undefined;
    return documentsRef.current.find((doc) => doc.files.some((file) => file.id === fileId));
  }

  function saveFiles(doc: VaultDocument, nextFiles: DocumentFile[]) {
    const updated = { ...doc, files: nextFiles, updatedAt: nowIso() };
    documentsRef.current = documentsRef.current.map((item) => (item.id === doc.id ? updated : item));
    actions.save("documents", updated);
  }

  const replacer = useReplaceFile({
    itemId: owner?.id ?? null,
    onReplaced: (previous, next) => {
      const doc = ownerOf(previous.id);
      if (!doc) return;
      saveFiles(doc, doc.files.map((file) => (file.id === previous.id ? next : file)));
      setActiveId(next.id);
    },
  });

  if (!active) return empty;

  const ActiveIcon = active.kind === "pdf" ? FileText : ImageIcon;
  const download = downloadActionFor(active, preview);
  const replacing = replacer.state?.fileId === active.id;
  const deleting = deletingId === active.id;
  const canView = preview.state.status === "ready" && preview.state.previewable;

  async function confirmDelete() {
    const file = pendingDelete;
    setConfirmOpen(false);
    if (!file) return;
    setDeletingId(file.id);
    try {
      await remove(file);
      const doc = ownerOf(file.id);
      if (doc) saveFiles(doc, doc.files.filter((item) => item.id !== file.id));
      toast.success(`${file.name} deleted`);
    } catch (error) {
      toast.error(fileErrorMessage(error));
    } finally {
      setDeletingId(undefined);
    }
  }

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className={cn("relative flex items-center justify-center bg-subtle", active.kind === "pdf" ? "h-80" : "h-52 sm:h-60")}>
        <FilePreviewFrame key={active.id} file={active} preview={preview} />
        {canView && active.kind === "image" && (
          <button type="button" tabIndex={-1} aria-hidden onClick={() => setViewingId(active.id)} className="absolute inset-0 cursor-zoom-in" />
        )}
        {canView && (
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

      <div className="flex items-center gap-1 border-t py-2 pr-1.5 pl-3.5">
        <ActiveIcon className="mr-2 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{active.name}</p>
          <p className="truncate font-mono text-xs text-muted-foreground tabular-nums" aria-live="polite">
            {replacing ? `Replacing · ${transferLabel(replacer.state?.progress ?? null)}` : fileMeta(active)}
          </p>
        </div>
        {preview.stored && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11 shrink-0 text-muted-foreground md:size-8"
            aria-label={download.label}
            disabled={download.disabled}
            onClick={download.run}
          >
            {download.busy ? <Loader2 className="motion-safe:animate-spin" aria-hidden /> : <Download aria-hidden />}
          </Button>
        )}
        {owner && (
          <>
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
                if (next) void replacer.start(active, next);
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-11 shrink-0 text-muted-foreground md:size-8"
              aria-label={replacing ? `Cancel replacing ${active.name}` : `Replace ${active.name}`}
              disabled={deleting || (replacer.state !== null && !replacing) || (replacing && !replacer.canCancel)}
              onClick={() => (replacing ? replacer.cancel() : inputRef.current?.click())}
            >
              {replacing ? <X aria-hidden /> : <FileUp aria-hidden />}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-11 shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive md:size-8"
              aria-label={`Delete ${active.name}`}
              disabled={deleting || replacing}
              onClick={() => {
                setPendingDelete(active);
                setConfirmOpen(true);
              }}
            >
              {deleting ? <Loader2 className="motion-safe:animate-spin" aria-hidden /> : <Trash2 aria-hidden />}
            </Button>
          </>
        )}
      </div>
      {preview.stored && !replacing && (
        <div className="px-3.5 pb-2 empty:hidden">
          <OfflineFileToggle key={active.id} file={active} />
        </div>
      )}
      {replacing && (
        <TransferBar progress={replacer.state?.progress ?? null} label={`Replacing ${active.name}`} className="h-0.5 rounded-none" />
      )}

      {files.length > 1 && (
        <ul className="flex gap-2 overflow-x-auto border-t px-3 py-2.5" aria-label="Attachments">
          {[...files.filter((file) => !file.derivedFrom?.length), ...files.filter((file) => file.derivedFrom?.length)].map((file, index, ordered) => (
            <li key={file.id} className={cn("shrink-0", file.derivedFrom?.length && !ordered[index - 1]?.derivedFrom?.length && "ml-2 border-l pl-3")}>
              <button
                type="button"
                onClick={() => setActiveId(file.id)}
                aria-pressed={file.id === active.id}
                aria-label={`Preview ${file.name}`}
                className={cn(
                  "flex size-14 items-center justify-center overflow-hidden rounded-lg border bg-subtle outline-none transition-colors duration-150 hover:border-foreground/20 focus-visible:ring-2 focus-visible:ring-ring",
                  file.id === active.id && "border-primary ring-1 ring-primary"
                )}
              >
                <FileThumbnail file={file} className="size-full rounded-lg border-0" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <FileViewer files={files} activeId={viewingId} onActiveChange={setViewingId} />

      <ConfirmDeleteDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Delete ${pendingDelete?.name ?? "file"} for good?`}
        description={`This file will be removed from ${owner?.title ?? "this document"}. You can't undo this.`}
        confirmLabel="Delete file"
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
