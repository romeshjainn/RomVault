"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, FileText, SearchX, Upload } from "lucide-react";
import { toast } from "sonner";
import { toastWithUndo } from "@/components/common/undo-toast";
import type { VaultDocument } from "@/lib/types";
import {
  allDocumentTags,
  documentExpiryStatus,
  documentTags,
  documentTypes,
  matchesDocumentQuery,
  canPinDocument,
  missingParts,
  needsDocumentRenewal,
  nextTitle,
  PIN_LIMIT_MESSAGE,
  pinnedFirst,
  sortDocuments,
  type DocumentSort,
} from "@/lib/document-types";
import { nowIso, plural } from "@/lib/format";
import type { MissingPart } from "@/lib/document-types";
import { haptic } from "@/lib/haptics";
import { useBackHandler } from "@/lib/native/back-navigation";
import { byId, getExpiringItems, isShareLive, type ExpiringItem } from "@/lib/selectors";
import { vehiclePapers, type VehiclePaper } from "@/lib/vehicles";
import { useVault, useTrackAccess } from "@/lib/vault-store";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/common/empty-state";
import { FormOverlay } from "@/components/common/form-overlay";
import { ALL_TAGS, DocumentToolbar, type DocumentFilter } from "@/components/documents/document-toolbar";
import { DocumentDetailSheet } from "@/components/documents/document-detail-sheet";
import type { DocumentAction } from "@/components/documents/document-actions-menu";
import { DocumentCategories } from "@/components/documents/document-categories";
import { DocumentList, type DocumentListLayout } from "@/components/documents/document-list";
import { RecentDocuments } from "@/components/documents/recent-documents";
import { DocumentForm, type DocumentSubmit, type DocumentTemplate } from "@/components/documents/document-form";
import { useSaveDocument } from "@/components/documents/use-save-document";
import { useDownloadFiles } from "@/components/files/use-download-files";
import { useAttachFiles } from "@/components/files/use-attach-files";
import { useOfflineDocuments } from "@/components/files/use-offline-documents";
import { fileErrorMessage } from "@/components/files/file-errors";
import { DocumentScanner } from "@/components/scanner/document-scanner";
import { ImageToPdfSheet } from "@/components/documents/image-to-pdf-sheet";
import { ShareDocumentSheet } from "@/components/documents/share-document-sheet";
import { SelectionBar } from "@/components/documents/selection-bar";
import { VehiclePapers } from "@/components/documents/vehicle-papers";

type DocumentsViewProps = {
  initialId?: string;
  startAdding?: boolean;
};

type Panel = "detail" | "edit" | "add" | "share" | null;

type ShareTarget = { ids: string[]; fromDetail: boolean; key: number; fileIds?: string[] };

const FORM_ID = "document-form";
const OVERLAY_EXIT_MS = 200;

function matchesFilter(doc: VaultDocument, filter: DocumentFilter) {
  if (filter === "all") return true;
  if (filter === "favorites") return Boolean(doc.favorite);
  if (filter === "expired") return documentExpiryStatus(doc)?.tone === "expired";
  if (filter === "attention") return needsDocumentRenewal(doc) && documentExpiryStatus(doc)?.tone !== "expired";
  if (filter === "incomplete") return missingParts(doc).length > 0;
  return doc.type === filter;
}

const smartLabels: Record<"all" | "favorites" | "expired" | "attention" | "incomplete", string> = {
  all: "All documents",
  favorites: "Favorites",
  expired: "Expired",
  attention: "Due soon",
  incomplete: "Missing info",
};

function filterLabel(filter: DocumentFilter) {
  if (filter in smartLabels) return smartLabels[filter as keyof typeof smartLabels];
  return documentTypes.find((type) => type.id === filter)?.label ?? "Documents";
}

const emptyFilterCopy: Partial<Record<DocumentFilter, { title: string; description: string }>> = {
  favorites: { title: "No favorites yet", description: "Open a document and tap the star to keep it here." },
  expired: { title: "Nothing has expired", description: "Every document with an expiry date is still valid." },
  attention: { title: "Nothing is due soon", description: "Documents close to their expiry date will show up here." },
  incomplete: { title: "Everything is complete", description: "All documents have their number, expiry date, details and files." },
};

const PAPER_ALERT_SUFFIX: Partial<Record<VehiclePaper["paper"]["kind"], string>> = { insurance: "ins", puc: "puc", rc: "rc" };

function hasAlert({ paper, vehicleId }: VehiclePaper, alerts: ExpiringItem[]) {
  return alerts.some(
    (item) =>
      item.id === `${vehicleId}-doc-${paper.id}` ||
      (item.id === `${vehicleId}-${PAPER_ALERT_SUFFIX[paper.kind]}` && (!paper.expiresOn || paper.expiresOn === item.date))
  );
}

function revokedNote(links: number) {
  return links > 0 ? `${plural(links, "active share link")} revoked with it` : undefined;
}

function panelFor(initialId: string | undefined, startAdding: boolean | undefined): Panel {
  if (startAdding) return "add";
  return initialId ? "detail" : null;
}

export function DocumentsView({ initialId, startAdding }: DocumentsViewProps) {
  const vault = useVault();
  const { documents, vehicles, shares, profile, actions } = vault;
  const router = useRouter();
  const downloadFiles = useDownloadFiles();
  const attach = useAttachFiles();
  const saveDocument = useSaveDocument();
  const offlineIds = useOfflineDocuments(documents);
  const documentsRef = useRef(documents);
  const [scanner, setScanner] = useState<{ open: boolean; documentId?: string }>({ open: false });
  const [pdfSheet, setPdfSheet] = useState<{ open: boolean; documentId?: string; key: number }>({ open: false, key: 0 });
  const [addingFiles, setAddingFiles] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<DocumentFilter>("all");
  const [sort, setSort] = useState<DocumentSort>("urgency");
  const [tagFilter, setTagFilter] = useState(ALL_TAGS);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [panel, setPanel] = useState<Panel>(panelFor(initialId, startAdding));
  const [subjectId, setSubjectId] = useState<string | null>(initialId ?? null);
  const [form, setForm] = useState<{ mode: "add" | "edit"; key: number; template?: DocumentTemplate; focus?: MissingPart }>({ mode: "add", key: 0 });
  const [share, setShare] = useState<ShareTarget>({ ids: [], fromDetail: false, key: 0 });
  const [link, setLink] = useState({ initialId, startAdding });

  if (link.initialId !== initialId || link.startAdding !== startAdding) {
    setLink({ initialId, startAdding });
    if (startAdding || initialId) {
      setSubjectId(initialId ?? null);
      setForm((current) => ({ mode: "add", key: current.key + 1 }));
      setPanel(panelFor(initialId, startAdding));
    }
  }

  useEffect(() => {
    documentsRef.current = documents;
  }, [documents]);

  const found = byId(documents, subjectId ?? undefined) ?? null;
  const [held, setHeld] = useState<VaultDocument | null>(found);
  if (found && found !== held) setHeld(found);
  const subject = found ?? held;
  useTrackAccess("documents", found?.id, panel === "detail");

  const reportedMissing = useRef<string | null>(null);
  useEffect(() => {
    if (!initialId || startAdding || reportedMissing.current === initialId) return;
    if (documents.some((doc) => doc.id === initialId)) return;
    reportedMissing.current = initialId;
    toast.error("Document not found", { description: "It may have been deleted." });
    router.replace("/documents", { scroll: false });
  }, [initialId, startAdding, documents, router]);

  const shareDocs = share.ids.map((id) => byId(documents, id)).filter((doc): doc is VaultDocument => Boolean(doc));
  const liveShares = shares.filter(isShareLive);
  const liveCount = (id: string) => liveShares.filter((item) => item.documentIds.includes(id)).length;

  const allVehicleAlerts = useMemo(() => getExpiringItems(vault).filter((item) => item.href.startsWith("/vehicle")), [vault]);

  const counts = useMemo(() => {
    const result = { all: documents.length } as Record<DocumentFilter, number>;
    for (const key of ["favorites", "expired", "attention", "incomplete"] as const) result[key] = documents.filter((doc) => matchesFilter(doc, key)).length;
    result.expired += allVehicleAlerts.filter((item) => item.status.tone === "expired").length;
    result.attention += allVehicleAlerts.filter((item) => item.status.tone !== "expired").length;
    for (const type of documentTypes) result[type.id] = documents.filter((doc) => doc.type === type.id).length;
    return result;
  }, [documents, allVehicleAlerts]);

  const completeCounts = useMemo(
    () =>
      Object.fromEntries(
        documentTypes.map((type) => [type.id, documents.filter((doc) => doc.type === type.id && missingParts(doc).length === 0).length])
      ) as Partial<Record<DocumentFilter, number>>,
    [documents]
  );

  const tags = useMemo(() => allDocumentTags(documents), [documents]);
  const activeTag = tagFilter !== ALL_TAGS && tags.includes(tagFilter) ? tagFilter : ALL_TAGS;

  const visible = useMemo(() => {
    const matched = documents.filter(
      (doc) =>
        matchesFilter(doc, filter) && (activeTag === ALL_TAGS || documentTags(doc).includes(activeTag)) && matchesDocumentQuery(doc, query)
    );
    return pinnedFirst(sortDocuments(matched, sort));
  }, [documents, query, filter, activeTag, sort]);
  const filtered = Boolean(query.trim()) || filter !== "all" || activeTag !== ALL_TAGS;

  const layout: DocumentListLayout = selecting || filtered ? "plain" : sort === "urgency" ? "grouped" : "flat";
  const urgencyFilter = !selecting && activeTag === ALL_TAGS && (filter === "expired" || filter === "attention");
  const needle = query.trim().toLowerCase();
  const vehicleAlerts =
    layout === "grouped"
      ? allVehicleAlerts
      : urgencyFilter
        ? allVehicleAlerts.filter(
            (item) => (item.status.tone === "expired") === (filter === "expired") && `${item.title} ${item.subtitle}`.toLowerCase().includes(needle)
          )
        : [];
  const nothingListed = visible.length === 0 && (vehicleAlerts.length === 0 || layout === "grouped");

  const papers = filter === "all" && activeTag === ALL_TAGS && !selecting
    ? vehiclePapers(vehicles, query).filter((paper) => documents.length === 0 || !hasAlert(paper, vehicleAlerts))
    : [];

  const onlyPapersMatch = visible.length === 0 && Boolean(query.trim()) && papers.length > 0;

  const visiblePicked = picked.filter((id) => visible.some((doc) => doc.id === id));

  function switchTo(next: Panel) {
    setPanel(null);
    window.setTimeout(() => setPanel(next), OVERLAY_EXIT_MS);
  }

  function changeQuery(value: string) {
    setQuery(value);
    setPicked([]);
  }

  function changeFilter(value: DocumentFilter) {
    setFilter(value);
    setPicked([]);
  }

  function changeTag(value: string) {
    setTagFilter(value);
    setPicked([]);
  }

  function resetFilters() {
    changeQuery("");
    setFilter("all");
    setTagFilter(ALL_TAGS);
  }

  function clearDeepLink() {
    if (initialId || startAdding) router.replace("/documents", { scroll: false });
  }

  function closePanel() {
    setPanel(null);
    clearDeepLink();
  }

  function setSelectMode(value: boolean) {
    setSelecting(value);
    setPicked([]);
  }

  useBackHandler(selecting, () => {
    setSelectMode(false);
    return "handled";
  });

  function open(id: string) {
    if (selecting) {
      setPicked((ids) => (ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]));
      return;
    }
    setSubjectId(id);
    setPanel("detail");
  }

  function openAdd(template?: DocumentTemplate) {
    setForm((current) => ({ mode: "add", key: current.key + 1, template }));
    setPanel("add");
  }

  function templateFrom(doc: VaultDocument): DocumentTemplate {
    const { type, holder, issuer, set, customTypeLabel } = doc;
    const values: Record<string, string> = doc.values.course ? { course: doc.values.course } : {};
    return { type, holder, issuer, set, customTypeLabel, values, title: nextTitle(doc.title) };
  }

  function addToSet(set: string) {
    const last = documents
      .filter((doc) => doc.set === set)
      .sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }))
      .at(-1);
    openAdd(last && templateFrom(last));
  }

  function openEdit(focus?: MissingPart) {
    setForm((current) => ({ mode: "edit", key: current.key + 1, focus }));
    switchTo("edit");
  }

  function download(doc: VaultDocument) {
    return downloadFiles(doc.files);
  }

  function openShare(ids: string[], fromDetail: boolean, fileIds?: string[]) {
    setShare((current) => ({ ids, fromDetail, key: current.key + 1, fileIds }));
    if (fromDetail) switchTo("share");
    else setPanel("share");
  }

  function closeShare() {
    if (share.fromDetail && subject && byId(documents, subject.id)) switchTo("detail");
    else setPanel(null);
  }

  function save(doc: VaultDocument, { linkedIds, addAnother }: DocumentSubmit) {
    const editing = form.mode === "edit";
    saveDocument(doc, linkedIds);
    haptic("success");
    setSubjectId(doc.id);
    if (editing) {
      toast.success(`${doc.title} saved`);
      switchTo("detail");
    } else {
      toast.success(`${doc.title} added`, { description: plural(doc.files.length, "file") + " attached" });
      if (addAnother) openAdd(templateFrom(doc));
      else closePanel();
    }
  }

  function toggleFavorite(doc: VaultDocument) {
    const favorite = !doc.favorite;
    actions.save("documents", { ...doc, favorite: favorite || undefined });
    toast.success(favorite ? `${doc.title} added to favorites` : `${doc.title} removed from favorites`);
  }

  function togglePin(doc: VaultDocument) {
    if (!canPinDocument(documents, doc)) {
      toast.error("Pin limit reached", { description: PIN_LIMIT_MESSAGE });
      return;
    }
    const pinned = !doc.pinnedAt;
    actions.save("documents", { ...doc, pinnedAt: pinned ? nowIso() : undefined });
    toast.success(pinned ? `${doc.title} pinned to the top` : `${doc.title} unpinned`);
  }

  async function addFilesTo(doc: VaultDocument, files: File[]) {
    setAddingFiles(true);
    const toastId = toast.loading(`Adding ${plural(files.length, "file")}…`);
    try {
      const stored = await attach(files, doc.id);
      const latest = byId(documentsRef.current, doc.id) ?? doc;
      actions.save("documents", { ...latest, files: [...latest.files, ...stored], updatedAt: nowIso() });
      toast.success(`${plural(stored.length, "file")} added to ${doc.title}`, { id: toastId });
    } catch (error) {
      toast.error(fileErrorMessage(error), { id: toastId });
    } finally {
      setAddingFiles(false);
    }
  }

  function deleteDocument(doc: VaultDocument) {
    const links = liveCount(doc.id);
    reportedMissing.current = doc.id;
    const undo = actions.remove("documents", doc.id);
    setSubjectId(null);
    setPicked((ids) => ids.filter((id) => id !== doc.id));
    closePanel();
    toastWithUndo(`${doc.title} deleted`, undo, revokedNote(links));
  }

  function deletePicked() {
    const links = liveShares.filter((item) => item.documentIds.some((id) => visiblePicked.includes(id))).length;
    const undo = visiblePicked.map((id) => actions.remove("documents", id));
    setSelectMode(false);
    toastWithUndo(`${plural(undo.length, "document")} deleted`, () => undo.reverse().forEach((restore) => restore()), revokedNote(links));
  }

  function runAction(id: string, action: DocumentAction) {
    const doc = byId(documents, id);
    if (!doc) return;
    if (action === "open") open(id);
    else if (action === "download") void download(doc);
    else if (action === "share") openShare([id], false);
    else if (action === "favorite") toggleFavorite(doc);
    else if (action === "pin") togglePin(doc);
    else if (action === "delete") deleteDocument(doc);
    else {
      setSubjectId(id);
      setForm((current) => ({ mode: "edit", key: current.key + 1 }));
      setPanel("edit");
    }
  }

  const editing = form.mode === "edit";
  const formOpen = panel === "add" || panel === "edit";

  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-10 lg:gap-y-6">
      <DocumentToolbar
        query={query}
        onQueryChange={changeQuery}
        total={documents.length}
        sort={sort}
        onSortChange={setSort}
        tags={tags}
        tag={activeTag}
        onTagChange={changeTag}
        onAdd={() => openAdd()}
        onScan={() => setScanner({ open: true })}
        onImageToPdf={() => setPdfSheet((current) => ({ open: true, key: current.key + 1 }))}
        selecting={selecting}
        onSelectingChange={setSelectMode}
      />

      {documents.length > 0 && (
        <DocumentCategories
          filter={filter}
          counts={counts}
          complete={completeCounts}
          onFilterChange={changeFilter}
          className="lg:sticky lg:top-20 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:self-start"
        />
      )}

      <div className="min-w-0 space-y-8 lg:col-start-2">
        {documents.length === 0 ? (
          <EmptyState icon={FileText} title="No documents yet" description="Upload a scan or photo of your Aadhaar, PAN or passport to keep it one tap away.">
            <Button onClick={() => openAdd()} className="h-11 md:h-9">
              <Upload aria-hidden />
              Upload document
            </Button>
          </EmptyState>
        ) : (
          <>
            {!filtered && !selecting && <RecentDocuments documents={documents} onOpen={open} />}

            <section aria-labelledby="documents-heading" className="space-y-4">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <h2 id="documents-heading" className="text-sm font-semibold tracking-tight">
                  {query.trim() ? "Search results" : filterLabel(filter)}
                </h2>
                <p className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
                  {onlyPapersMatch ? `No documents match · ${plural(papers.length, "vehicle paper")} ${papers.length === 1 ? "matches" : "match"}` : plural(visible.length, "document")}
                  {urgencyFilter && vehicleAlerts.length > 0 && ` · ${plural(vehicleAlerts.length, "vehicle renewal")}`}
                  {activeTag !== ALL_TAGS && ` tagged #${activeTag}`}
                </p>
                {filtered && (!nothingListed || onlyPapersMatch) && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="-my-3 min-h-11 rounded-sm px-1 text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring md:my-0 md:min-h-0"
                  >
                    Clear
                  </button>
                )}
              </div>

              {liveShares.length > 0 && !selecting && (
                <Link
                  href="/shared"
                  className="-mt-2 inline-flex min-h-11 items-center gap-1 rounded-sm text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring md:min-h-8"
                >
                  {plural(liveShares.length, "active share link")}
                  <ChevronRight className="size-4" aria-hidden />
                </Link>
              )}

              {onlyPapersMatch ? null : nothingListed ? (
                query.trim() || activeTag !== ALL_TAGS || !emptyFilterCopy[filter] ? (
                  <EmptyState
                    icon={SearchX}
                    title={query.trim() ? `No results for “${query.trim()}”` : "No documents match these filters"}
                    description="Try a different name, number or tag, or clear your filters."
                  >
                    <Button variant="outline" onClick={resetFilters} className="h-11 md:h-9">
                      Clear filters
                    </Button>
                  </EmptyState>
                ) : (
                  <EmptyState icon={FileText} title={emptyFilterCopy[filter]!.title} description={emptyFilterCopy[filter]!.description}>
                    <Button variant="outline" onClick={resetFilters} className="h-11 md:h-9">
                      Show all documents
                    </Button>
                  </EmptyState>
                )
              ) : (
                <DocumentList
                  documents={visible}
                  layout={layout}
                  vehicleAlerts={vehicleAlerts}
                  selectedIds={selecting ? picked : undefined}
                  offlineIds={offlineIds}
                  onOpen={open}
                  onAction={runAction}
                  onAddToSet={addToSet}
                />
              )}
            </section>
          </>
        )}

        <VehiclePapers papers={papers} />

        {selecting && (
          <SelectionBar
            count={visiblePicked.length}
            total={visible.length}
            onSelectAll={() => setPicked(visible.map((doc) => doc.id))}
            onClear={() => setPicked([])}
            onShare={() => openShare(visiblePicked, false)}
            onDelete={deletePicked}
            onCancel={() => setSelectMode(false)}
          />
        )}
      </div>

      <DocumentDetailSheet
        document={subject}
        open={panel === "detail"}
        onOpenChange={(isOpen) => (isOpen ? setPanel("detail") : closePanel())}
        onNavigate={closePanel}
        onToggleFavorite={() => subject && toggleFavorite(subject)}
        onTogglePin={() => subject && togglePin(subject)}
        onAddFiles={(files) => subject && void addFilesTo(subject, files)}
        addingFiles={addingFiles}
        onScan={() => {
          if (!subject) return;
          setPanel(null);
          setScanner({ open: true, documentId: subject.id });
        }}
        onImageToPdf={() => {
          if (!subject) return;
          setPanel(null);
          setPdfSheet((current) => ({ open: true, documentId: subject.id, key: current.key + 1 }));
        }}
        onSharePdf={(fileId) => subject && openShare([subject.id], true, [fileId])}
        onEdit={openEdit}
        onShare={() => subject && openShare([subject.id], true)}
        onDownload={() => subject && void download(subject)}
        onDelete={() => subject && deleteDocument(subject)}
      />

      <FormOverlay
        open={formOpen}
        onOpenChange={(isOpen) => {
          if (isOpen) return;
          if (editing) switchTo("detail");
          else closePanel();
        }}
        title={editing && subject ? `Edit ${subject.title}` : "Add document"}
        description={editing ? undefined : "Add a photo or file, then choose the type."}
        formId={FORM_ID}
        submitLabel={editing ? "Save changes" : "Add document"}
      >
        <DocumentForm
          key={`form-${form.key}`}
          id={FORM_ID}
          document={editing ? (subject ?? undefined) : undefined}
          holder={profile.name}
          tagSuggestions={tags}
          template={editing ? undefined : form.template}
          focus={editing ? form.focus : undefined}
          onSubmit={save}
        />
      </FormOverlay>

      <DocumentScanner
        open={scanner.open}
        onOpenChange={(isOpen) => {
          setScanner((current) => ({ ...current, open: isOpen }));
          if (!isOpen && scanner.documentId && byId(documents, scanner.documentId)) setPanel((current) => current ?? "detail");
        }}
        documentId={scanner.documentId}
        onSaved={(id, created) => {
          setSubjectId(id);
          if (created) {
            setForm((current) => ({ mode: "edit", key: current.key + 1 }));
            setPanel("edit");
          } else setPanel("detail");
        }}
      />

      <ImageToPdfSheet
        key={`pdf-${pdfSheet.key}`}
        open={pdfSheet.open}
        onOpenChange={(isOpen) => {
          setPdfSheet((current) => ({ ...current, open: isOpen }));
          if (!isOpen && pdfSheet.documentId && byId(documents, pdfSheet.documentId)) setPanel("detail");
        }}
        documentId={pdfSheet.documentId}
        onShare={(documentId, fileId) => {
          setPdfSheet((current) => ({ ...current, open: false }));
          setSubjectId(documentId);
          window.setTimeout(() => openShare([documentId], false, [fileId]), OVERLAY_EXIT_MS);
        }}
      />

      <ShareDocumentSheet
        key={`share-${share.key}`}
        initialFileIds={share.fileIds}
        documents={shareDocs}
        open={panel === "share"}
        onOpenChange={(isOpen) => (isOpen ? setPanel("share") : closeShare())}
        onCreated={() => {
          if (!share.fromDetail) setSelectMode(false);
        }}
      />
    </div>
  );
}
