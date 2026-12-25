"use client";

import { Check, Clock, CloudCheck, Pin, Star, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DocumentTypeId, VaultDocument } from "@/lib/types";
import { documentExpiryStatus, documentTypeLabel, getDocumentType, missingPartChip, missingParts } from "@/lib/document-types";
import { expiryTextClass, formatDate } from "@/lib/format";
import { DocumentActionsMenu, type DocumentAction } from "@/components/documents/document-actions-menu";

const typeEdge: Record<DocumentTypeId, string> = {
  aadhaar: "bg-doc-aadhaar",
  pan: "bg-doc-pan",
  passport: "bg-doc-passport",
  "driving-license": "bg-doc-license",
  "voter-id": "bg-doc-voter",
  certificate: "bg-doc-certificate",
  marksheet: "bg-doc-marksheet",
  medical: "bg-cat-medical",
  insurance: "bg-cat-insurance",
  custom: "bg-cat-document",
};

export function shortExpiryLabel(days: number) {
  if (days < 0) return "Expired";
  if (days === 0) return "Today";
  return `${days}d left`;
}

type DocumentRowProps = {
  document: VaultDocument;
  selection?: "selected" | "unselected";
  offline?: boolean;
  onOpen: () => void;
  onAction: (action: DocumentAction) => void;
};

export function DocumentRow({ document, selection, offline, onOpen, onAction }: DocumentRowProps) {
  const config = getDocumentType(document.type);
  const TypeIcon = config.icon;
  const status = documentExpiryStatus(document);
  const flagged = status && status.tone !== "valid" ? status : null;
  const StatusIcon = flagged?.tone === "expired" ? TriangleAlert : Clock;
  const missing = missingParts(document);
  const selected = selection === "selected";

  return (
    <li
      className={cn(
        "min-w-0 overflow-hidden rounded-xl border bg-card shadow-card transition-[border-color,box-shadow] duration-200 hover:border-foreground/15",
        selected && "border-primary ring-1 ring-primary"
      )}
    >
      <div className="relative flex min-w-0 items-center gap-3 py-3 pl-3 md:gap-4 md:pl-4">
        <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl text-card shadow-card", typeEdge[document.type] ?? typeEdge.custom)}>
          <TypeIcon className="size-5" aria-hidden />
        </span>

        <button
          type="button"
          data-slot="document-open"
          onClick={onOpen}
          aria-label={selection ? `Select ${document.title}` : undefined}
          aria-pressed={selection ? selected : undefined}
          aria-haspopup={selection ? undefined : "dialog"}
          className="flex min-w-0 flex-1 items-center gap-2 text-left outline-none after:absolute after:inset-0 focus-visible:after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
        >
          <span className="min-w-0">
            <span data-slot="document-title" className="block truncate text-sm font-semibold">
              {document.title}
            </span>
            <span className={cn("block truncate text-xs font-medium", config.tint)}>{documentTypeLabel(document)}</span>
            {missing.length > 0 && (
              <span className="mt-1 flex flex-wrap gap-1" aria-label="Missing information">
                {missing.slice(0, 4).map((part) => (
                  <span key={part} className="rounded-md border border-dashed px-1.5 py-0.5 text-[11px] leading-none font-medium text-muted-foreground">
                    {missingPartChip(document.type, part)}
                  </span>
                ))}
                {missing.length > 4 && (
                  <span className="rounded-md border border-dashed px-1.5 py-0.5 text-[11px] leading-none font-medium text-muted-foreground">+{missing.length - 4} more</span>
                )}
              </span>
            )}
          </span>
          {offline && <CloudCheck className="size-3.5 shrink-0 text-muted-foreground" role="img" aria-label="Available offline" />}
          {document.pinnedAt && <Pin className="size-3.5 shrink-0 fill-primary text-primary" role="img" aria-label="Pinned" />}
          {document.favorite && <Star className="size-3.5 shrink-0 fill-primary text-primary" role="img" aria-label="Favorite" />}
          {flagged && (
            <span data-slot="document-expiry" className={cn("ml-auto flex shrink-0 items-center gap-1 text-xs font-medium", expiryTextClass[flagged.tone])}>
              <StatusIcon className="size-3.5" aria-hidden />
              <span aria-hidden className="font-mono tabular-nums sm:hidden">
                {shortExpiryLabel(flagged.days)}
              </span>
              <span className="max-sm:sr-only">
                {flagged.label}
                <span className="max-lg:hidden">{` · ${formatDate(document.expiresOn)}`}</span>
              </span>
            </span>
          )}
        </button>

        {selection ? (
          <span
            aria-hidden
            className={cn(
              "mx-2.5 flex size-6 shrink-0 items-center justify-center rounded-full border transition-colors duration-150",
              selected ? "border-primary bg-primary text-primary-foreground" : "bg-card"
            )}
          >
            {selected && <Check className="size-3.5" />}
          </span>
        ) : (
          <div className="relative z-10 flex shrink-0 items-center pr-1 md:pr-2">
            <DocumentActionsMenu document={document} onAction={onAction} />
          </div>
        )}
      </div>
    </li>
  );
}
