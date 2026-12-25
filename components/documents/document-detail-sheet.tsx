"use client";

import { useRef, useState } from "react";
import { AlertTriangle, CalendarClock, ChevronRight, CircleCheck, CircleDashed, Clock, CloudCheck, CloudDownload, Download, FileStack, FilePlus2, IdCard, Link2, ListPlus, MoreHorizontal, Pencil, Pin, Plus, ScanLine, Share2, Star, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { VaultDocument } from "@/lib/types";
import {
  describeMissing,
  type MissingPart,
  documentExpiryStatus,
  documentTags,
  documentTypeLabel,
  getDocumentType,
  missingPartChip,
  missingPartName,
  missingParts,
  reminderLabel,
} from "@/lib/document-types";
import { needsRenewal, expiryToneClass, formatDate, formatDateTime, plural } from "@/lib/format";
import { isShareLive, sharesForDocument } from "@/lib/selectors";
import { useVault } from "@/lib/vault-store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DetailOverlay } from "@/components/common/detail-overlay";
import { DetailAccordion, DetailAccordionSection } from "@/components/common/detail-accordion";
import { MaskedValue } from "@/components/common/masked-value";
import { RelatedItemsSection } from "@/components/relations/related-items-section";
import { DocumentFace } from "@/components/documents/document-face";
import { DocumentPreview } from "@/components/documents/document-preview";
import { GeneratedPdfs } from "@/components/documents/generated-pdfs";
import { ATTACHMENT_ACCEPT, storedFileRef } from "@/components/files/attachment-ref";
import { useKeepOffline } from "@/components/files/use-keep-offline";
import { useOfflineDocuments } from "@/components/files/use-offline-documents";

type DocumentDetailSheetProps = {
  document: VaultDocument | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit?: (focus?: MissingPart) => void;
  onShare?: () => void;
  onDownload?: () => void;
  onDelete?: () => void;
  onToggleFavorite?: () => void;
  onTogglePin?: () => void;
  onAddFiles?: (files: File[]) => void;
  onScan?: () => void;
  onImageToPdf?: () => void;
  onSharePdf?: (fileId: string) => void;
  addingFiles?: boolean;
  onNavigate?: () => void;
};

type DetailItem = { label: string; value?: string; mono?: boolean; date?: boolean };

function DetailList({ items }: { items: DetailItem[] }) {
  const filled = items.filter((item) => item.value);
  if (filled.length === 0) return <p className="py-1 text-sm text-muted-foreground">Nothing added yet.</p>;
  return (
    <dl className="divide-y">
      {filled.map((item) => (
        <div key={item.label} className="flex items-baseline justify-between gap-4 py-2.5">
          <dt className="shrink-0 text-sm text-muted-foreground">{item.label}</dt>
          <dd className={cn("min-w-0 text-right text-sm break-words", (item.mono || item.date) && "font-mono tabular-nums")}>
            {item.date ? formatDate(item.value) : item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function DocumentDetailSheet({
  document,
  open,
  onOpenChange,
  onEdit,
  onShare,
  onDownload,
  onDelete,
  onToggleFavorite,
  onTogglePin,
  onAddFiles,
  onScan,
  onImageToPdf,
  onSharePdf,
  addingFiles,
  onNavigate,
}: DocumentDetailSheetProps) {
  const { shares } = useVault();
  const fileInput = useRef<HTMLInputElement>(null);
  const [held, setHeld] = useState(document);
  if (document && document !== held) setHeld(document);
  const doc = document ?? held;
  const offlineIds = useOfflineDocuments(doc ? [doc] : []);
  const keepOffline = useKeepOffline();

  if (!doc) return null;

  const config = getDocumentType(doc.type);
  const Icon = config.icon;
  const status = documentExpiryStatus(doc);
  const typeLabel = documentTypeLabel(doc);
  const missing = missingParts(doc);
  const tags = documentTags(doc);
  const needsAttention = needsRenewal(status?.tone);
  const StatusIcon = status?.tone === "expired" ? AlertTriangle : Clock;
  const liveShares = sharesForDocument({ shares }, doc.id).filter(isShareLive);
  const latestExpiry = liveShares.reduce<string | undefined>(
    (latest, share) => (!latest || share.link.expiresAt > latest ? share.link.expiresAt : latest),
    undefined
  );

  const details: DetailItem[] = [
    { label: "Set", value: doc.set },
    { label: "Name on document", value: doc.holder },
    ...config.fields.map((field) => ({
      label: field.label,
      value: doc.values[field.key],
      mono: field.mono,
      date: field.type === "date",
    })),
  ];
  const validity: DetailItem[] = [
    { label: config.issuerLabel, value: doc.issuer },
    { label: "Issued on", value: doc.issuedOn, date: true },
    { label: "Expires on", value: doc.expiresOn, date: true },
    { label: "Shown as due soon", value: reminderLabel(doc) },
  ];
  const custom: DetailItem[] = doc.customFields.map((field) => ({ label: field.label, value: field.value }));
  const offline = offlineIds.has(doc.id);
  const canKeepOffline = keepOffline.supported && !offline && doc.files.some((file) => storedFileRef(file));
  const hasMenu = Boolean(onDelete) || (Boolean(onDownload) && doc.files.length > 0) || canKeepOffline;

  return (
    <DetailOverlay
      open={open}
      onOpenChange={onOpenChange}
      title={doc.title}
      description={doc.holder ? `${typeLabel} · ${doc.holder}` : typeLabel}
      header={
        <div className="mb-2 flex items-center gap-2">
          <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", config.accent)}>
            <Icon className="size-5" aria-hidden />
          </span>
          <div className="ml-auto flex items-center gap-1">
            {offline && <CloudCheck className="mr-1 size-4 text-muted-foreground" role="img" aria-label="Available offline" />}
            {status && !needsAttention && <Badge className={expiryToneClass[status.tone]}><CircleCheck aria-hidden />{status.label}</Badge>}
            {onTogglePin && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className={cn("size-11 shrink-0 md:size-8", doc.pinnedAt ? "text-primary hover:text-primary" : "text-muted-foreground")}
                aria-label="Pin to top"
                aria-pressed={Boolean(doc.pinnedAt)}
                onClick={onTogglePin}
              >
                <Pin className={cn(doc.pinnedAt && "fill-current")} aria-hidden />
              </Button>
            )}
            {onToggleFavorite && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className={cn("size-11 shrink-0 md:size-8", doc.favorite ? "text-primary hover:text-primary" : "text-muted-foreground")}
                aria-label="Favorite"
                aria-pressed={Boolean(doc.favorite)}
                onClick={onToggleFavorite}
              >
                <Star className={cn(doc.favorite && "fill-current")} aria-hidden />
              </Button>
            )}
          </div>
        </div>
      }
      footer={
        (onEdit || onShare || hasMenu) && (
          <div className="flex w-full gap-2">
            {onEdit && (
              <Button variant="outline" onClick={() => onEdit()} className="h-11 flex-1 bg-card md:h-9">
                <Pencil aria-hidden />
                Edit
              </Button>
            )}
            {onShare && (
              <Button onClick={onShare} className="h-11 flex-1 md:h-9">
                <Share2 aria-hidden />
                Share
              </Button>
            )}
            {hasMenu && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon" className="size-11 shrink-0 bg-card md:size-9" aria-label="More actions">
                    <MoreHorizontal aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" side="top" className="w-48">
                  {onDownload && doc.files.length > 0 && (
                    <DropdownMenuItem onSelect={onDownload}>
                      <Download aria-hidden />
                      Download files
                    </DropdownMenuItem>
                  )}
                  {canKeepOffline && (
                    <DropdownMenuItem disabled={keepOffline.saving} onSelect={() => void keepOffline.keep(doc.files, doc.title)}>
                      <CloudDownload aria-hidden />
                      Keep available offline
                    </DropdownMenuItem>
                  )}
                  {onDelete && ((onDownload && doc.files.length > 0) || canKeepOffline) && <DropdownMenuSeparator />}
                  {onDelete && (
                    <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                      <Trash2 aria-hidden />
                      Delete document
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        )
      }
    >
      <div className="space-y-5">
        {status && needsAttention && (
          <div className={cn("flex items-start gap-3 rounded-lg px-3.5 py-3", expiryToneClass[status.tone])}>
            <StatusIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium">
                {status.tone === "expired" ? "This document has expired" : status.label}
                {` · ${formatDate(doc.expiresOn)}`}
              </p>
              <p className="mt-0.5 text-xs opacity-90">Renewed it already? Update the new expiry date.</p>
            </div>
            {onEdit && (
              <Button size="sm" variant="outline" className="h-11 shrink-0 bg-card md:h-8" onClick={() => onEdit("expiry")}>
                Update
              </Button>
            )}
          </div>
        )}

        {missing.length > 0 && (
          <div className="flex items-start gap-3 rounded-lg border border-dashed px-3.5 py-2.5">
            <CircleDashed className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium">{describeMissing(missing, doc.type)}</p>
              <p className="text-xs text-muted-foreground">Add it so it&apos;s ready when you need it.</p>
              {onEdit && (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {missing.map((part) => (
                    <li key={part}>
                      <Button size="sm" variant="outline" className="h-11 bg-card md:h-8" aria-label={`Add ${missingPartName(doc.type, part)}`} onClick={() => onEdit(part)}>
                        <Plus aria-hidden />
                        {missingPartChip(doc.type, part)}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        <DocumentPreview
          key={doc.id}
          files={doc.files}
          empty={
            <div className="space-y-3">
              <DocumentFace document={doc} revealed={false} />
              <div className="rounded-xl border border-dashed bg-subtle px-4 py-4 text-center">
                <p className="text-sm font-medium">No files attached</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {onEdit ? "Edit the document to add a scan or photo." : "Add a scan so it's ready when you need it."}
                </p>
              </div>
            </div>
          }
        />

        {(onAddFiles || onScan || onImageToPdf) && (
          <div className="flex flex-wrap gap-2">
            {onAddFiles && (
              <>
                <input
                  ref={fileInput}
                  type="file"
                  multiple
                  accept={ATTACHMENT_ACCEPT}
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden
                  onChange={(event) => {
                    const files = Array.from(event.target.files ?? []);
                    event.target.value = "";
                    if (files.length > 0) onAddFiles(files);
                  }}
                />
                <Button variant="outline" disabled={addingFiles} onClick={() => fileInput.current?.click()} className="h-11 bg-card md:h-9">
                  <FilePlus2 aria-hidden />
                  {addingFiles ? "Adding…" : "Add file"}
                </Button>
              </>
            )}
            {onScan && (
              <Button variant="outline" onClick={onScan} className="h-11 bg-card md:h-9">
                <ScanLine aria-hidden />
                Scan pages
              </Button>
            )}
            {onImageToPdf && doc.files.some((file) => file.kind === "image") && (
              <Button variant="outline" onClick={onImageToPdf} className="h-11 bg-card md:h-9">
                <FileStack aria-hidden />
                Image to PDF
              </Button>
            )}
          </div>
        )}

        <GeneratedPdfs files={doc.files} onShare={onSharePdf} />

        {doc.number && (
          <div className="rounded-xl border bg-subtle px-3.5 pt-3 pb-2">
            <p className="text-xs text-muted-foreground">{config.numberLabel}</p>
            <MaskedValue value={doc.number} label={config.numberLabel} size="lg" className="-mr-1.5" />
          </div>
        )}

        {tags.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label="Tags">
            {tags.map((tag) => (
              <li key={tag} className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                #{tag}
              </li>
            ))}
          </ul>
        )}

        <DetailAccordion defaultValue={["details", "validity"]}>
          <DetailAccordionSection value="details" title="Details" icon={IdCard}>
            <DetailList items={details} />
          </DetailAccordionSection>
          <DetailAccordionSection value="validity" title="Dates and issuer" icon={CalendarClock}>
            <DetailList items={validity} />
          </DetailAccordionSection>
          {custom.length > 0 && (
            <DetailAccordionSection value="custom" title="Additional details" icon={ListPlus} meta={custom.length}>
              <DetailList items={custom} />
            </DetailAccordionSection>
          )}
          <DetailAccordionSection
            value="sharing"
            title="Sharing"
            icon={Link2}
            meta={liveShares.length > 0 ? plural(liveShares.length, "active link") : "Not shared"}
          >
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                {latestExpiry
                  ? `${plural(liveShares.length, "link")} active · latest expires ${formatDateTime(latestExpiry)}`
                  : "Create a link that expires automatically."}
              </p>
              {onShare && (
                <Button variant="outline" onClick={onShare} className="h-11 w-full justify-between md:h-9">
                  {liveShares.length > 0 ? "Manage links" : "Create share link"}
                  <ChevronRight aria-hidden />
                </Button>
              )}
            </div>
          </DetailAccordionSection>
        </DetailAccordion>

        <RelatedItemsSection item={{ collection: "documents", id: doc.id }} onNavigate={onNavigate} />

        <p className="text-xs text-muted-foreground">Last updated {formatDate(doc.updatedAt)}</p>
      </div>
    </DetailOverlay>
  );
}
