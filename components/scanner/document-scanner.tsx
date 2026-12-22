"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Camera, Check, Crop, ImagePlus, Loader2, Plus, RotateCw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { DocumentTypeId, VaultDocument } from "@/lib/types";
import { documentTypes, sortDocuments } from "@/lib/document-types";
import { formatDate, newId, nowIso, plural, todayIso } from "@/lib/format";
import { buildPdf } from "@/lib/pdf/to-jpeg";
import { useVault } from "@/lib/vault-store";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fileErrorMessage } from "@/components/files/file-errors";
import { useAttachFiles } from "@/components/files/use-attach-files";
import { CornerEditor } from "@/components/scanner/corner-editor";
import { DEFAULT_QUAD } from "@/components/scanner/detect-corners";
import { enhanceLabels, type EnhanceMode } from "@/components/scanner/enhance";
import type { Quad } from "@/components/scanner/perspective";
import { canvasFromFile, findCorners, renderPage, toBlob } from "@/components/scanner/process-page";
import { useCamera } from "@/components/scanner/use-camera";

type ScanPage = { id: string; source: HTMLCanvasElement; quad: Quad; mode: EnhanceMode; rotate: number; blob: Blob; url: string };
type Draft = { source: HTMLCanvasElement; url: string; quad: Quad; pageId?: string };
type Stage = "capture" | "adjust" | "review";
type Target = "new" | string;

type DocumentScannerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  documentId?: string;
  onSaved?: (documentId: string, created: boolean) => void;
  onFiles?: (files: File[]) => void;
};

const MODES = Object.keys(enhanceLabels) as EnhanceMode[];

export function DocumentScanner({ open, onOpenChange, documentId, onSaved, onFiles }: DocumentScannerProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-0 left-0 flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none p-0 sm:max-w-none"
      >
        <DialogTitle className="sr-only">Scan document</DialogTitle>
        <DialogDescription className="sr-only">Capture, crop and save pages of a document.</DialogDescription>
        {open && <ScannerBody documentId={documentId} onClose={() => onOpenChange(false)} onSaved={onSaved} onFiles={onFiles} />}
      </DialogContent>
    </Dialog>
  );
}

function ScannerBody({ documentId, onClose, onSaved, onFiles }: { documentId?: string; onClose: () => void; onSaved?: (id: string, created: boolean) => void; onFiles?: (files: File[]) => void }) {
  const { documents, profile, actions } = useVault();
  const attach = useAttachFiles();
  const [stage, setStage] = useState<Stage>("capture");
  const [pages, setPages] = useState<ScanPage[]>([]);
  const [activeId, setActiveId] = useState<string>();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [asPdf, setAsPdf] = useState(true);
  const [title, setTitle] = useState(() => `Scan ${formatDate(todayIso())}`);
  const [target, setTarget] = useState<Target>(documentId ?? "new");
  const [docType, setDocType] = useState<DocumentTypeId>("custom");
  const [queue, setQueue] = useState<HTMLCanvasElement[]>([]);
  const documentsRef = useRef(documents);
  const pagesRef = useRef(pages);
  const draftRef = useRef(draft);
  const pickerRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    documentsRef.current = documents;
    pagesRef.current = pages;
    draftRef.current = draft;
  });
  useEffect(
    () => () => {
      pagesRef.current.forEach((page) => URL.revokeObjectURL(page.url));
      if (draftRef.current) URL.revokeObjectURL(draftRef.current.url);
    },
    [],
  );

  const active = pages.find((page) => page.id === activeId) ?? pages[0];

  async function startDraft(source: HTMLCanvasElement, pageId?: string, quad?: Quad) {
    const url = URL.createObjectURL(await toBlob(source, 0.9));
    setDraft((previous) => {
      if (previous) URL.revokeObjectURL(previous.url);
      return { source, url, quad: quad ?? findCorners(source), pageId };
    });
    setStage("adjust");
  }

  async function nextFromQueue() {
    const [next, ...rest] = queue;
    setQueue(rest);
    if (next) await startDraft(next);
    else setStage(pagesRef.current.length > 0 ? "review" : "capture");
  }

  async function accept(source: HTMLCanvasElement) {
    setBusy("Finding the page edges…");
    try {
      await startDraft(source);
    } catch (error) {
      toast.error(fileErrorMessage(error));
    } finally {
      setBusy(null);
    }
  }

  async function pickFiles(list: FileList | null) {
    const files = Array.from(list ?? []).filter((file) => file.type.startsWith("image/"));
    if (files.length === 0) {
      if (list?.length) toast.error("Choose a photo or image file.");
      return;
    }
    setBusy("Opening photos…");
    try {
      const canvases: HTMLCanvasElement[] = [];
      for (const file of files) canvases.push(await canvasFromFile(file));
      setQueue(canvases.slice(1));
      await startDraft(canvases[0]);
    } catch {
      toast.error("Couldn't open that image. Try a JPEG or PNG photo.");
    } finally {
      setBusy(null);
    }
  }

  async function applyDraft() {
    if (!draft) return;
    setBusy("Cropping…");
    try {
      const existing = pages.find((page) => page.id === draft.pageId);
      const mode = existing?.mode ?? "color";
      const rotate = existing?.rotate ?? 0;
      const blob = await renderPage(draft.source, draft.quad, mode, rotate);
      const url = URL.createObjectURL(blob);
      if (existing) {
        URL.revokeObjectURL(existing.url);
        setPages((list) => list.map((page) => (page.id === existing.id ? { ...page, quad: draft.quad, blob, url } : page)));
        setActiveId(existing.id);
        URL.revokeObjectURL(draft.url);
        setDraft(null);
        setStage("review");
      } else {
        const page: ScanPage = { id: newId("scan"), source: draft.source, quad: draft.quad, mode, rotate, blob, url };
        setPages((list) => [...list, page]);
        setActiveId(page.id);
        URL.revokeObjectURL(draft.url);
        setDraft(null);
        pagesRef.current = [...pagesRef.current, page];
        await nextFromQueue();
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't crop the page.");
    } finally {
      setBusy(null);
    }
  }

  async function restyle(page: ScanPage, change: Partial<Pick<ScanPage, "mode" | "rotate">>) {
    const next = { ...page, ...change };
    setBusy("Updating page…");
    try {
      const blob = await renderPage(next.source, next.quad, next.mode, next.rotate);
      URL.revokeObjectURL(page.url);
      setPages((list) => list.map((item) => (item.id === page.id ? { ...next, blob, url: URL.createObjectURL(blob) } : item)));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't update the page.");
    } finally {
      setBusy(null);
    }
  }

  function removePage(page: ScanPage) {
    URL.revokeObjectURL(page.url);
    const rest = pages.filter((item) => item.id !== page.id);
    setPages(rest);
    setActiveId(rest[0]?.id);
    if (rest.length === 0) setStage("capture");
  }

  function movePage(page: ScanPage, by: -1 | 1) {
    setPages((list) => {
      const index = list.findIndex((item) => item.id === page.id);
      const to = index + by;
      if (to < 0 || to >= list.length) return list;
      const next = [...list];
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    });
  }

  async function save() {
    if (pages.length === 0) return;
    const name = title.trim() || `Scan ${formatDate(todayIso())}`;
    const existing = target === "new" ? undefined : documents.find((doc) => doc.id === target);
    setBusy("Saving…");
    try {
      const itemId = existing?.id ?? newId("doc");
      const files: File[] = asPdf
        ? [new File([await buildPdf(pages.map((page) => ({ blob: page.blob })))], `${name}.pdf`, { type: "application/pdf" })]
        : pages.map((page, index) => new File([page.blob], pages.length > 1 ? `${name} ${index + 1}.jpg` : `${name}.jpg`, { type: "image/jpeg" }));
      if (onFiles) {
        onFiles(files);
        onClose();
        return;
      }
      const stored = await attach(files, itemId, asPdf ? { pages: pages.length } : {});
      let saved: VaultDocument;
      if (existing) {
        const latest = documentsRef.current.find((doc) => doc.id === existing.id) ?? existing;
        saved = { ...latest, files: [...latest.files, ...stored], updatedAt: nowIso() };
      } else {
        saved = {
          id: itemId,
          type: docType,
          title: name,
          holder: profile.name,
          number: "",
          issuer: "",
          values: {},
          customFields: [],
          files: stored,
          updatedAt: nowIso(),
        };
      }
      actions.save("documents", saved);
      toast.success(existing ? `Added to ${existing.title}` : `${name} saved`, { description: plural(pages.length, "page") });
      onSaved?.(saved.id, !existing);
      onClose();
    } catch (error) {
      toast.error(fileErrorMessage(error));
    } finally {
      setBusy(null);
    }
  }

  const header = (
    <div className="flex h-14 shrink-0 items-center gap-2 border-b px-3">
      <Button variant="ghost" size="icon" className="size-11 md:size-9" aria-label="Close scanner" onClick={onClose} disabled={busy === "Saving…"}>
        <X aria-hidden />
      </Button>
      <p className="min-w-0 flex-1 truncate text-sm font-semibold">
        {stage === "capture" ? "Scan document" : stage === "adjust" ? "Adjust corners" : plural(pages.length, "page")}
      </p>
      {busy && (
        <span role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 motion-safe:animate-spin" aria-hidden />
          {busy}
        </span>
      )}
    </div>
  );

  const picker = (
    <input
      ref={pickerRef}
      type="file"
      accept="image/*"
      multiple
      className="sr-only"
      tabIndex={-1}
      aria-hidden
      onChange={(event) => {
        void pickFiles(event.target.files);
        event.target.value = "";
      }}
    />
  );

  if (stage === "capture") {
    return (
      <>
        {header}
        {picker}
        <CaptureStage
          onCapture={(canvas) => void accept(canvas)}
          onPick={() => pickerRef.current?.click()}
          onDone={pages.length > 0 ? () => setStage("review") : undefined}
          pageCount={pages.length}
          disabled={busy !== null}
        />
      </>
    );
  }

  if (stage === "adjust" && draft) {
    return (
      <>
        {header}
        <div className="flex min-h-0 flex-1 items-center justify-center bg-subtle p-3">
          <CornerEditor
            src={draft.url}
            width={draft.source.width}
            height={draft.source.height}
            quad={draft.quad}
            onChange={(quad) => setDraft((current) => current && { ...current, quad })}
          />
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button variant="outline" className="h-11 md:h-9" onClick={() => setDraft((current) => current && { ...current, quad: DEFAULT_QUAD })}>
            Reset corners
          </Button>
          <Button
            variant="outline"
            className="h-11 md:h-9"
            onClick={() => {
              if (draft.pageId) {
                setStage("review");
                setDraft(null);
              } else void nextFromQueue();
            }}
          >
            {draft.pageId ? "Cancel" : pages.length > 0 || queue.length > 0 ? "Skip" : "Retake"}
          </Button>
          <Button className="ml-auto h-11 md:h-9" onClick={() => void applyDraft()} disabled={busy !== null}>
            <Crop aria-hidden />
            Crop page
          </Button>
        </div>
      </>
    );
  }

  return (
    <>
      {header}
      {picker}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div className="flex min-h-0 flex-1 items-center justify-center bg-subtle p-3">
          {active && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={active.url} alt={`Page ${pages.indexOf(active) + 1} preview`} className="max-h-full max-w-full rounded-md object-contain shadow-card" />
          )}
        </div>

        <div className="flex max-h-[50dvh] shrink-0 flex-col gap-4 overflow-y-auto border-t p-3 md:max-h-none md:w-80 md:border-t-0 md:border-l">
          <ul className="flex gap-2 overflow-x-auto pb-1" aria-label="Pages">
            {pages.map((page, index) => (
              <li key={page.id} className="shrink-0">
                <button
                  type="button"
                  aria-label={`Page ${index + 1}`}
                  aria-pressed={page.id === active?.id}
                  onClick={() => setActiveId(page.id)}
                  className={cn(
                    "block h-16 w-12 overflow-hidden rounded-md border bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    page.id === active?.id && "border-primary ring-1 ring-primary",
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={page.url} alt="" className="size-full object-cover" />
                </button>
              </li>
            ))}
            <li className="shrink-0">
              <button
                type="button"
                aria-label="Add another page"
                onClick={() => setStage("capture")}
                className="flex h-16 w-12 items-center justify-center rounded-md border border-dashed text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus aria-hidden />
              </button>
            </li>
          </ul>

          {active && (
            <div className="space-y-3">
              <div role="group" aria-label="Filter" className="grid grid-cols-3 gap-1.5">
                {MODES.map((mode) => (
                  <Button
                    key={mode}
                    variant={active.mode === mode ? "default" : "outline"}
                    aria-pressed={active.mode === mode}
                    disabled={busy !== null}
                    onClick={() => void restyle(active, { mode })}
                    className="h-11 px-1 text-xs md:h-9"
                  >
                    {enhanceLabels[mode]}
                  </Button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button variant="outline" className="h-11 md:h-9" disabled={busy !== null} onClick={() => void restyle(active, { rotate: (active.rotate + 90) % 360 })}>
                  <RotateCw aria-hidden />
                  Rotate
                </Button>
                <Button
                  variant="outline"
                  className="h-11 md:h-9"
                  disabled={busy !== null}
                  onClick={() => void startDraft(active.source, active.id, active.quad)}
                >
                  <Crop aria-hidden />
                  Corners
                </Button>
                <Button variant="outline" size="icon" className="size-11 md:size-9" aria-label="Move page earlier" disabled={pages.indexOf(active) === 0} onClick={() => movePage(active, -1)}>
                  <ArrowLeft aria-hidden />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  className="size-11 md:size-9"
                  aria-label="Move page later"
                  disabled={pages.indexOf(active) === pages.length - 1}
                  onClick={() => movePage(active, 1)}
                >
                  <ArrowRight aria-hidden />
                </Button>
                <Button variant="outline" size="icon" className="size-11 text-destructive md:size-9" aria-label="Delete page" onClick={() => removePage(active)}>
                  <Trash2 aria-hidden />
                </Button>
              </div>
            </div>
          )}

          <div className="space-y-3 border-t pt-3">
            {!onFiles && (
              <label className="block space-y-1.5 text-sm">
                <span className="text-muted-foreground">Save to</span>
                <Select value={target} onValueChange={setTarget}>
                  <SelectTrigger className="h-11! w-full bg-card md:h-9!" aria-label="Save to">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="new">New document</SelectItem>
                    {sortDocuments(documents, "name").map((doc) => (
                      <SelectItem key={doc.id} value={doc.id}>
                        {doc.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
            )}
            {!onFiles && target === "new" && (
              <label className="block space-y-1.5 text-sm">
                <span className="text-muted-foreground">Type</span>
                <Select value={docType} onValueChange={(value) => setDocType(value as DocumentTypeId)}>
                  <SelectTrigger className="h-11! w-full bg-card md:h-9!" aria-label="Document type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {documentTypes.map((type) => (
                      <SelectItem key={type.id} value={type.id}>
                        {type.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
            )}
            <label className="block space-y-1.5 text-sm">
              <span className="text-muted-foreground">{!onFiles && target === "new" ? "Title" : "File name"}</span>
              <Input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={80} className="h-11 md:h-9" />
            </label>
            <div role="group" aria-label="Format" className="grid grid-cols-2 gap-1.5">
              <Button variant={asPdf ? "default" : "outline"} aria-pressed={asPdf} onClick={() => setAsPdf(true)} className="h-11 md:h-9">
                One PDF
              </Button>
              <Button variant={asPdf ? "outline" : "default"} aria-pressed={!asPdf} onClick={() => setAsPdf(false)} className="h-11 md:h-9">
                Separate images
              </Button>
            </div>
            <Button className="h-11 w-full md:h-9" onClick={() => void save()} disabled={busy !== null || pages.length === 0}>
              <Check aria-hidden />
              {onFiles ? "Add" : "Save"} {plural(pages.length, "page")}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}

type CaptureStageProps = {
  onCapture: (canvas: HTMLCanvasElement) => void;
  onPick: () => void;
  onDone?: () => void;
  pageCount: number;
  disabled: boolean;
};

function CaptureStage({ onCapture, onPick, onDone, pageCount, disabled }: CaptureStageProps) {
  const { videoRef, state, capture } = useCamera();
  const live = state === "live";

  return (
    <>
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-subtle">
        <video ref={videoRef} playsInline muted className={cn("size-full object-contain", !live && "invisible")} />
        {!live && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
            {state === "starting" ? (
              <Loader2 className="size-6 text-muted-foreground motion-safe:animate-spin" aria-label="Starting camera" />
            ) : (
              <>
                <Camera className="size-8 text-muted-foreground" aria-hidden />
                <p className="text-sm font-medium">{state === "denied" ? "Camera access is off" : "No camera available"}</p>
                <p className="max-w-xs text-sm text-muted-foreground">Choose photos from your device instead. You can crop and enhance them the same way.</p>
              </>
            )}
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center justify-between gap-2 border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Button variant="outline" className="h-11 md:h-9" onClick={onPick} disabled={disabled}>
          <ImagePlus aria-hidden />
          Choose photos
        </Button>
        <Button
          size="icon"
          className="size-14 rounded-full"
          aria-label="Take photo"
          disabled={!live || disabled}
          onClick={() => {
            const canvas = capture();
            if (canvas) onCapture(canvas);
          }}
        >
          <Camera aria-hidden />
        </Button>
        {onDone ? (
          <Button className="h-11 md:h-9" onClick={onDone}>
            Done ({pageCount})
          </Button>
        ) : (
          <span className="w-24" aria-hidden />
        )}
      </div>
    </>
  );
}
