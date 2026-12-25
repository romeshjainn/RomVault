"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Layers, Pin, Plus, TriangleAlert } from "lucide-react";
import type { VaultDocument } from "@/lib/types";
import { documentCategories, documentExpiryStatus, groupDocumentSets, isPinned, missingParts, needsDocumentRenewal } from "@/lib/document-types";
import type { ExpiringItem } from "@/lib/selectors";
import { plural } from "@/lib/format";
import { Button } from "@/components/ui/button";
import type { DocumentAction } from "@/components/documents/document-actions-menu";
import { DocumentRow } from "@/components/documents/document-row";
import { VehicleAlertRow } from "@/components/documents/vehicle-alert-row";

export type DocumentListLayout = "plain" | "flat" | "grouped";

type DocumentListProps = {
  documents: VaultDocument[];
  layout: DocumentListLayout;
  vehicleAlerts?: ExpiringItem[];
  selectedIds?: string[];
  offlineIds?: ReadonlySet<string>;
  onOpen: (id: string) => void;
  onAction: (id: string, action: DocumentAction) => void;
  onAddToSet: (set: string) => void;
};

type AttentionEntry = { kind: "document"; doc: VaultDocument; days: number } | { kind: "vehicle"; item: ExpiringItem; days: number };

const listClass = "flex flex-col gap-2.5";
const headingClass = "mb-2.5 flex items-center gap-2 text-sm font-semibold tracking-tight";

export function attentionEntries(documents: VaultDocument[], vehicleAlerts: ExpiringItem[]): AttentionEntry[] {
  const docs = documents
    .filter((doc) => !isPinned(doc) && needsDocumentRenewal(doc))
    .map((doc): AttentionEntry => ({ kind: "document", doc, days: documentExpiryStatus(doc)!.days }));
  const vehicles = vehicleAlerts.map((item): AttentionEntry => ({ kind: "vehicle", item, days: item.status.days }));
  return [...docs, ...vehicles].map((entry, index) => ({ entry, index })).sort((a, b) => a.entry.days - b.entry.days || a.index - b.index).map(({ entry }) => entry);
}

export function DocumentList({ documents, layout, vehicleAlerts = [], selectedIds, offlineIds, onOpen, onAction, onAddToSet }: DocumentListProps) {
  const [openSets, setOpenSets] = useState<string[]>([]);

  const row = (doc: VaultDocument) => (
    <DocumentRow
      key={doc.id}
      document={doc}
      selection={selectedIds && (selectedIds.includes(doc.id) ? "selected" : "unselected")}
      offline={offlineIds?.has(doc.id)}
      onOpen={() => onOpen(doc.id)}
      onAction={(action) => onAction(doc.id, action)}
    />
  );

  if (layout === "plain")
    return (
      <ul className={listClass}>
        {documents.map(row)}
        {vehicleAlerts.map((item) => (
          <VehicleAlertRow key={item.id} item={item} />
        ))}
      </ul>
    );

  const toggle = (set: string) => setOpenSets((sets) => (sets.includes(set) ? sets.filter((entry) => entry !== set) : [...sets, set]));

  const rows = (docs: VaultDocument[]) =>
    groupDocumentSets(docs).map(({ set, docs: members }) => {
      if (!set) return row(members[0]);
      const open = openSets.includes(set);
      const incomplete = members.filter((doc) => missingParts(doc).length > 0).length;
      return (
        <li key={`set:${set}`} className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-card">
          <div className="relative flex min-w-0 items-center gap-3 py-3 pl-3 md:gap-4 md:pl-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
              <Layers className="size-5" aria-hidden />
            </span>
            <button
              type="button"
              aria-expanded={open}
              aria-label={open ? `Close set ${set}` : `Open set ${set}, ${plural(members.length, "document")}`}
              onClick={() => toggle(set)}
              className="min-w-0 flex-1 text-left outline-none after:absolute after:inset-0 focus-visible:after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
            >
              <span className="block truncate text-sm font-medium">{set}</span>
              <span className="mt-0.5 block truncate text-sm text-muted-foreground">
                {plural(members.length, "document")} in this set
                {incomplete > 0 && ` · ${incomplete} missing info`}
              </span>
            </button>
            {open && (
              <Button variant="ghost" className="relative z-10 h-11 text-muted-foreground md:h-8" onClick={() => onAddToSet(set)}>
                <Plus aria-hidden />
                <span className="max-sm:sr-only">Add to set</span>
              </Button>
            )}
            {open ? (
              <ChevronDown className="mr-3 size-4 shrink-0 text-muted-foreground" aria-hidden />
            ) : (
              <ChevronRight className="mr-3 size-4 shrink-0 text-muted-foreground" aria-hidden />
            )}
          </div>
          {open && <ul className="flex flex-col gap-2 border-t bg-subtle p-2.5">{members.map(row)}</ul>}
        </li>
      );
    });

  const pinned = documents.filter(isPinned);
  const pinnedSection = pinned.length > 0 && (
    <section aria-labelledby="group-pinned">
      <h3 id="group-pinned" className={headingClass}>
        <Pin className="size-3.5 text-primary" aria-hidden />
        Pinned
        <span className="font-normal text-muted-foreground tabular-nums">{pinned.length}</span>
      </h3>
      <ul className={listClass}>{pinned.map(row)}</ul>
    </section>
  );

  if (layout === "flat") {
    const rest = documents.filter((doc) => !isPinned(doc));
    return (
      <div className="space-y-8">
        {pinnedSection}
        {rest.length > 0 && <ul className={listClass}>{rows(rest)}</ul>}
      </div>
    );
  }

  const attention = attentionEntries(documents, vehicleAlerts);
  const flaggedIds = new Set(attention.flatMap((entry) => (entry.kind === "document" ? [entry.doc.id] : [])));
  const groups = documentCategories
    .map((category) => ({ category, docs: documents.filter((doc) => !isPinned(doc) && !flaggedIds.has(doc.id) && category.types.includes(doc.type)) }))
    .filter((group) => group.docs.length > 0);

  return (
    <div className="space-y-8">
      {pinnedSection}
      {attention.length > 0 && (
        <section aria-labelledby="group-attention">
          <h3 id="group-attention" className={headingClass}>
            <TriangleAlert className="size-3.5 text-warning" aria-hidden />
            Needs attention
            <span className="font-normal text-muted-foreground tabular-nums">{attention.length}</span>
          </h3>
          <ul className={listClass}>{attention.map((entry) => (entry.kind === "document" ? row(entry.doc) : <VehicleAlertRow key={entry.item.id} item={entry.item} />))}</ul>
        </section>
      )}
      {groups.map(({ category, docs }) => (
        <section key={category.id} aria-labelledby={`group-${category.id}`}>
          <h3 id={`group-${category.id}`} className="mb-2.5 flex items-baseline gap-2 text-sm font-semibold tracking-tight">
            {category.label}
            <span className="font-normal text-muted-foreground tabular-nums">{docs.length}</span>
          </h3>
          <ul className={listClass}>{rows(docs)}</ul>
        </section>
      ))}
    </div>
  );
}
