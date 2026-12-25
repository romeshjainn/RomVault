"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ChevronRight, FilePlus2, Link2, Upload } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { DocumentFile, Vehicle, VehicleDocument, VehicleDocumentKind } from "@/lib/types";
import { formatDate, formatFileSize, getExpiryStatus, newId, nowIso, plural, todayIso } from "@/lib/format";
import { isShareLive } from "@/lib/selectors";
import { useVault } from "@/lib/vault-store";
import {
  documentExpiry,
  documentKinds,
  documentSlots,
  getRenewals,
  guessDocumentKind,
  kindSyncsRenewal,
  renewalToneStyles,
  vehicleName,
  vehiclePaperDocument,
  withKindExpiry,
  type Renewal,
} from "@/lib/vehicles";
import { Button } from "@/components/ui/button";
import { ConfirmDeleteDialog } from "@/components/common/confirm-delete-dialog";
import { VehicleLinkedPapers } from "@/components/vehicles/vehicle-linked-papers";
import { DocumentPreviewSheet } from "@/components/vehicles/document-preview-sheet";
import { VehicleDocumentFormOverlay } from "@/components/vehicles/vehicle-document-form-overlay";
import { ShareDocumentSheet } from "@/components/documents/share-document-sheet";
import { LinkItemsPicker } from "@/components/relations/link-items-picker";
import { ATTACHMENT_ACCEPT } from "@/components/files/attachment-ref";
import { fileErrorMessage } from "@/components/files/file-errors";
import { FileThumbnail } from "@/components/files/file-thumbnail";
import { UploadRow } from "@/components/files/upload-row";
import { useAttachmentActions } from "@/components/files/use-attachment-actions";
import { useUploadQueue } from "@/components/files/use-upload-queue";

type VehicleDocumentsProps = { vehicle: Vehicle };

const renewalKeys: Partial<Record<VehicleDocumentKind, Renewal["key"]>> = { rc: "registration", insurance: "insurance", puc: "puc" };

const OVERLAY_EXIT_MS = 200;

const rowClass = "flex min-h-14 w-full items-center gap-3 px-4 py-3";

export function VehicleDocuments({ vehicle }: VehicleDocumentsProps) {
  const { actions, shares } = useVault();
  const [sharing, setSharing] = useState<{ id?: string; key: number; open: boolean }>({ key: 0, open: false });
  const [selectedId, setSelectedId] = useState<string>();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [editingId, setEditingId] = useState<string>();
  const [editOpen, setEditOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<VehicleDocument>();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [deletingId, setDeletingId] = useState<string>();
  const documents = vehicle.documents;
  const selected = documents.find((document) => document.id === selectedId);
  const shared = documents.find((document) => document.id === sharing.id);
  const liveLinks = (id: string) => shares.filter((share) => isShareLive(share) && share.documentIds.includes(id));
  const editing = documents.find((document) => document.id === editingId);
  const renewals = getRenewals(vehicle);
  const slots = documentSlots(vehicle);
  const others = documents.filter((document) => !(slots as VehicleDocumentKind[]).includes(document.kind));

  const vehicleRef = useRef(vehicle);
  const slotKinds = useRef(new Map<string, VehicleDocumentKind>());
  const { remove } = useAttachmentActions();

  useEffect(() => {
    vehicleRef.current = vehicle;
  }, [vehicle]);

  function saveVehicle(update: (current: Vehicle) => Vehicle) {
    const next = { ...update(vehicleRef.current), updatedAt: nowIso() };
    vehicleRef.current = next;
    actions.save("vehicles", next);
  }

  function openEdit(id: string) {
    setEditingId(id);
    setEditOpen(true);
  }

  const uploads = useUploadQueue({
    itemId: vehicle.id,
    onUploaded: (file, uploadId) => {
      const chosen = slotKinds.current.get(uploadId);
      slotKinds.current.delete(uploadId);
      const kind = chosen ?? guessDocumentKind(file.name);
      const added: VehicleDocument = {
        id: newId("vd"),
        kind,
        title: chosen && chosen !== "other" ? documentKinds[chosen].label : file.name.replace(/\.[^.]+$/, "") || documentKinds[kind].label,
        file,
        addedOn: todayIso(),
      };
      saveVehicle((current) => ({ ...current, documents: [added, ...current.documents] }));
      toast.success(`${added.title} added`, {
        description: kind === "other" ? "Set its type and validity to track renewals." : documentKinds[kind].label,
        action: { label: "Edit details", onClick: () => openEdit(added.id) },
      });
    },
  });

  function addFiles(files: FileList | null, kind?: VehicleDocumentKind) {
    if (!files?.length) return;
    const ids = uploads.add(files);
    if (kind) ids.forEach((id) => slotKinds.current.set(id, kind));
  }

  function dropUpload(id: string) {
    slotKinds.current.delete(id);
    uploads.cancel(id);
  }

  function replaceFile(document: VehicleDocument, file: DocumentFile) {
    saveVehicle((current) => ({
      ...current,
      documents: current.documents.map((item) => (item.id === document.id ? { ...item, file } : item)),
    }));
  }

  function saveDetails(next: VehicleDocument) {
    saveVehicle((current) => {
      const updated = { ...current, documents: current.documents.map((item) => (item.id === next.id ? next : item)) };
      return kindSyncsRenewal(next.kind) ? withKindExpiry(updated, next.kind, next.expiresOn) : updated;
    });
    setEditOpen(false);
    toast.success(`${next.title} saved`);
  }

  async function confirmDelete() {
    const target = pendingDelete;
    setConfirmOpen(false);
    if (!target) return;
    setDeletingId(target.id);
    const toastId = toast.loading(`Deleting ${target.title}…`);
    try {
      for (const share of liveLinks(target.id)) await actions.revokeShare(share.id);
      await remove(target.file);
      saveVehicle((current) => ({ ...current, documents: current.documents.filter((item) => item.id !== target.id) }));
      toast.success(`${target.title} deleted`, { id: toastId });
    } catch (error) {
      toast.error(fileErrorMessage(error), { id: toastId });
    } finally {
      setDeletingId(undefined);
    }
  }

  function documentRow(document: VehicleDocument) {
    const expiresOn = documentExpiry(vehicle, document);
    const expiry = getExpiryStatus(expiresOn);
    return (
      <li key={document.id}>
        <button
          type="button"
          onClick={() => {
            setSelectedId(document.id);
            setPreviewOpen(true);
          }}
          className={cn(rowClass, "text-left outline-none transition-colors duration-150 hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset")}
        >
          <FileThumbnail file={document.file} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{document.title}</span>
            <span className="block truncate font-mono text-xs text-muted-foreground tabular-nums">
              {document.title !== documentKinds[document.kind].label && <span className="font-sans">{documentKinds[document.kind].label} · </span>}
              {document.file.kind === "image" ? "Image" : "PDF"}
              {document.file.pages ? ` · ${plural(document.file.pages, "page")}` : ""} · {formatFileSize(document.file.sizeKb)}
              {expiresOn && expiry?.tone === "valid" ? ` · Valid till ${formatDate(expiresOn)}` : ""}
            </span>
          </span>
          {expiry && expiry.tone !== "valid" && (
            <span className={cn("shrink-0 text-xs font-medium", renewalToneStyles[expiry.tone].text)}>{expiry.label}</span>
          )}
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      </li>
    );
  }

  function emptySlot(kind: VehicleDocumentKind) {
    const meta = documentKinds[kind];
    const Icon = meta.icon;
    const key = renewalKeys[kind];
    const renewal = key ? renewals.find((item) => item.key === key) : undefined;
    const status = renewal && renewal.tone !== "missing" ? renewal : undefined;
    return (
      <li key={`slot-${kind}`} className={rowClass}>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-dashed text-muted-foreground">
          <Icon className="size-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-muted-foreground">{meta.label}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {status ? (
              <span className={cn(status.tone !== "valid" && renewalToneStyles[status.tone].text)}>{status.status} · no file yet</span>
            ) : (
              "No file yet"
            )}
          </span>
        </span>
        <label className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md border bg-card transition-colors duration-150 hover:bg-accent has-focus-visible:ring-2 has-focus-visible:ring-ring md:hidden">
          <input
            type="file"
            accept="image/*"
            capture="environment"
            aria-label={`Take a photo of ${meta.label.toLowerCase()}`}
            className="sr-only"
            onChange={(event) => {
              addFiles(event.target.files, kind);
              event.target.value = "";
            }}
          />
          <Camera className="size-4" aria-hidden />
        </label>
        <label className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border bg-card px-3 text-sm font-medium transition-colors duration-150 hover:bg-accent has-focus-visible:ring-2 has-focus-visible:ring-ring md:h-8">
          <input
            type="file"
            multiple
            accept={ATTACHMENT_ACCEPT}
            aria-label={`Attach ${meta.label.toLowerCase()}`}
            className="sr-only"
            onChange={(event) => {
              addFiles(event.target.files, kind);
              event.target.value = "";
            }}
          />
          <Upload className="size-4" aria-hidden />
          <span className="max-sm:sr-only">Attach</span>
        </label>
      </li>
    );
  }

  const pendingKind = pendingDelete?.kind;

  return (
    <section aria-labelledby="vehicle-documents-heading" className="space-y-2.5">
      <div className="flex min-h-10 items-center justify-between gap-3">
        <h3 id="vehicle-documents-heading" className="text-base font-semibold">
          Documents
          {documents.length > 0 && <span className="ml-1.5 font-mono text-sm font-normal text-muted-foreground tabular-nums">{documents.length}</span>}
        </h3>
        <Button variant="ghost" size="sm" className="h-11 text-muted-foreground md:h-8" onClick={() => setPickerOpen(true)}>
          <Link2 aria-hidden />
          Link from Documents
        </Button>
      </div>

      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        <VehicleLinkedPapers vehicle={vehicle} />
        {slots.flatMap((kind) => {
          const filed = documents.filter((document) => document.kind === kind);
          return filed.length > 0 ? filed.map(documentRow) : [emptySlot(kind)];
        })}
        {others.map(documentRow)}

        {uploads.entries.map((entry) => (
          <li key={entry.id}>
            <UploadRow entry={entry} variant="row" onCancel={dropUpload} onRetry={uploads.retry} onDismiss={dropUpload} />
          </li>
        ))}

        <li>
          <label
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              addFiles(event.dataTransfer.files);
            }}
            className={cn(
              rowClass,
              "cursor-pointer text-sm text-muted-foreground transition-colors duration-150 hover:bg-accent/40 hover:text-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-inset",
              dragging && "bg-primary/5 text-foreground",
            )}
          >
            <input
              type="file"
              multiple
              accept={ATTACHMENT_ACCEPT}
              className="sr-only"
              onChange={(event) => {
                addFiles(event.target.files);
                event.target.value = "";
              }}
            />
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-dashed">
              <FilePlus2 className="size-4" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block font-medium">Attach another document</span>
              <span className="block text-xs">PDF or image, up to 25 MB. Drop here or browse</span>
            </span>
          </label>
        </li>
      </ul>

      <DocumentPreviewSheet
        document={selected}
        expiresOn={selected ? documentExpiry(vehicle, selected) : undefined}
        open={previewOpen && Boolean(selected)}
        itemId={vehicle.id}
        deleting={Boolean(selected) && deletingId === selected?.id}
        onOpenChange={setPreviewOpen}
        onReplaced={replaceFile}
        onEdit={(document) => {
          setPreviewOpen(false);
          openEdit(document.id);
        }}
        onShare={(document) => {
          setPreviewOpen(false);
          window.setTimeout(() => setSharing((current) => ({ id: document.id, key: current.key + 1, open: true })), OVERLAY_EXIT_MS);
        }}
        onDelete={(document) => {
          setPreviewOpen(false);
          setPendingDelete(document);
          setConfirmOpen(true);
        }}
      />

      {shared && (
        <ShareDocumentSheet
          key={sharing.key}
          documents={[vehiclePaperDocument(vehicle, shared)]}
          open={sharing.open}
          onOpenChange={(isOpen) => {
            setSharing((current) => ({ ...current, open: isOpen }));
            if (!isOpen) window.setTimeout(() => setPreviewOpen(true), OVERLAY_EXIT_MS);
          }}
        />
      )}

      <VehicleDocumentFormOverlay open={editOpen} onOpenChange={setEditOpen} vehicle={vehicle} document={editing} onSave={saveDetails} />

      <LinkItemsPicker
        item={{ collection: "vehicles", id: vehicle.id }}
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        title="Link from Documents"
        collections={["documents"]}
      />

      <ConfirmDeleteDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Delete ${pendingDelete?.title ?? "document"}?`}
        description={`${pendingDelete?.file.name ?? "This file"} will be permanently deleted from ${vehicleName(vehicle)}. This can't be undone.${
          pendingKind && kindSyncsRenewal(pendingKind) ? " The renewal date saved on the vehicle stays as it is." : ""
        }${pendingDelete && liveLinks(pendingDelete.id).length > 0 ? ` ${plural(liveLinks(pendingDelete.id).length, "active share link")} to it will be revoked.` : ""}`}
        onConfirm={() => void confirmDelete()}
      />
    </section>
  );
}
