"use client";

import { FileText } from "lucide-react";
import { cn } from "@/lib/utils";
import { documentTypes } from "@/lib/document-types";
import { expiryTextClass, expiryToneClass, formatDate, getExpiryStatus } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import type { SharedDetail, SharedDocument, SharedFile } from "@/lib/sharing/bundle";
import { SharedFiles, type SharedFileState } from "./shared-files";
import { SharedValue } from "./shared-value";

type SharedDocumentCardProps = {
  document: SharedDocument;
  fileStates: Record<string, SharedFileState>;
  allowDownload: boolean;
  downloadingId: string | null;
  onDownload: (file: SharedFile, url: string) => void;
  onRetry: () => void;
};

type Item = SharedDetail & { expiry?: boolean };

function DetailList({ title, items }: { title: string; items: Item[] }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h3 className="text-sm font-semibold">{title}</h3>
      <dl className="mt-1 divide-y">
        {items.map((item, index) => {
          const status = item.expiry ? getExpiryStatus(item.value) : null;
          const due = status && status.tone !== "valid" ? status : null;
          return (
          <div key={`${item.label}-${index}`} className="flex items-baseline justify-between gap-4 py-2.5">
            <dt className="shrink-0 text-sm text-muted-foreground">{item.label}</dt>
            <dd className={cn("min-w-0 text-right text-sm break-words", (item.mono || item.date) && "font-mono tabular-nums", due && expiryTextClass[due.tone])}>
              {item.date ? formatDate(item.value) : item.value}
            </dd>
          </div>
          );
        })}
      </dl>
    </section>
  );
}

export function SharedDocumentCard({ document: doc, fileStates, allowDownload, downloadingId, onDownload, onRetry }: SharedDocumentCardProps) {
  const config = documentTypes.find((type) => type.id === doc.type);
  const Icon = config?.icon ?? FileText;
  const expiry = getExpiryStatus(doc.expiresOn);
  const details: SharedDetail[] = [{ label: "Name on document", value: doc.holder }, ...doc.details].filter((item) => item.value);
  const validity: Item[] = [
    ...(doc.issuer ? [{ label: doc.issuerLabel, value: doc.issuer }] : []),
    ...(doc.issuedOn ? [{ label: "Issued on", value: doc.issuedOn, date: true }] : []),
    ...(doc.expiresOn ? [{ label: "Expires on", value: doc.expiresOn, date: true, expiry: true }] : []),
  ];

  return (
    <article aria-labelledby={`doc-${doc.id}`} className="scroll-mt-16 rounded-xl border bg-card p-4 shadow-card md:p-5">
      <header className="flex items-center gap-3">
        <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", config?.accent ?? "bg-muted text-muted-foreground")}>
          <Icon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id={`doc-${doc.id}`} className="truncate text-base font-semibold tracking-tight">
            {doc.title || doc.typeLabel}
          </h2>
          <p className="truncate text-xs text-muted-foreground">
            {doc.typeLabel}
            {doc.holder ? ` · ${doc.holder}` : ""}
          </p>
        </div>
        {expiry && <Badge className={cn("ml-auto shrink-0", expiryToneClass[expiry.tone])}>{expiry.label}</Badge>}
      </header>

      <div className="mt-5 space-y-5">
        {doc.number && <SharedValue label={doc.numberLabel} value={doc.number} />}
        <SharedFiles
          files={doc.files}
          states={fileStates}
          allowDownload={allowDownload}
          downloadingId={downloadingId}
          onDownload={onDownload}
          onRetry={onRetry}
        />
        <DetailList title="Details" items={details} />
        <DetailList title="Issue and validity" items={validity} />
        <DetailList title="Additional details" items={doc.customFields} />
      </div>
    </article>
  );
}
