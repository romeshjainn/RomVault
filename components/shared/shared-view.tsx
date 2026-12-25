"use client";

import { useRef, useState } from "react";
import { CloudOff, RotateCw, Search, Share2, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useVault } from "@/lib/vault-store";
import type { VaultDocument } from "@/lib/types";
import { shareHeading } from "@/lib/shares";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ShareStats } from "@/components/shared/share-stats";
import { ShareRow } from "@/components/shared/share-row";
import { ShareDetailSheet } from "@/components/shared/share-detail-sheet";
import { RevokeShareDialog } from "@/components/shared/revoke-share-dialog";
import { SharedEmptyState } from "@/components/shared/shared-empty-state";
import { compareViews, displayShareUrl, type ShareView } from "@/components/shared/share-sync";
import { shareSubjects } from "@/components/shared/share-subjects";
import { DocumentPicker } from "@/components/shared/document-picker";
import { ShareDocumentSheet } from "@/components/documents/share-document-sheet";
import { useShareViews } from "@/components/shared/use-share-server";

type Tab = "active" | "history";

const TABS: { value: Tab; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "history", label: "History" },
];

const PANEL_ID = "shared-links-panel";
const OVERLAY_EXIT_MS = 200;
const tabId = (value: Tab) => `shared-tab-${value}`;

type SharedViewProps = { initialId?: string };

const viewById = (views: ShareView[], id?: string | null) => (id ? views.find((view) => view.share.id === id) : undefined);
const tabOf = (view: ShareView): Tab => (view.share.status === "active" ? "active" : "history");

export function SharedView({ initialId }: SharedViewProps) {
  const vault = useVault();
  const { views, now, serverState, serverError, refresh, revoke } = useShareViews();
  const initialView = viewById(views, initialId);

  const [tab, setTab] = useState<Tab>(initialView ? tabOf(initialView) : "active");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(initialView ? initialView.share.id : null);
  const [detailOpen, setDetailOpen] = useState(Boolean(initialView));
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [prevInitialId, setPrevInitialId] = useState(initialId);
  const [retrying, setRetrying] = useState(false);
  const [sharePanel, setSharePanel] = useState<"pick" | "share" | null>(null);
  const [picked, setPicked] = useState<{ ids: string[]; key: number }>({ ids: [], key: 0 });
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ active: null, history: null });

  if (initialId !== prevInitialId) {
    setPrevInitialId(initialId);
    const target = viewById(views, initialId);
    if (target) {
      setTab(tabOf(target));
      setOpenId(target.share.id);
      setDetailOpen(true);
    }
  }

  const sorted = [...views].sort(compareViews);
  const counts = {
    active: sorted.filter((view) => view.share.status === "active").length,
    history: sorted.filter((view) => view.share.status !== "active").length,
  };

  const q = query.trim().toLowerCase();
  const visible = sorted
    .filter((view) => (tab === "active") === (view.share.status === "active"))
    .map((view) => ({ view, documents: shareSubjects(vault, view.share).documents }))
    .filter(({ view, documents }) => {
      if (!q) return true;
      return [view.share.link.recipient ?? "", displayShareUrl(view.share.link.url), ...documents.map((doc) => doc.title)]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });

  const openView = viewById(views, openId) ?? null;
  const revokeView = viewById(views, revokeId) ?? null;
  const openSubjects = openView ? shareSubjects(vault, openView.share) : { documents: [], hrefs: {} };
  const revokeDocuments = revokeView ? shareSubjects(vault, revokeView.share).documents : [];
  const shareDocs = picked.ids.map((id) => vault.documents.find((doc) => doc.id === id)).filter((doc): doc is VaultDocument => Boolean(doc));

  function openPicker() {
    setPicked((current) => ({ ids: [], key: current.key + 1 }));
    setSharePanel("pick");
  }

  function startShare(ids: string[]) {
    setSharePanel(null);
    window.setTimeout(() => {
      setPicked((current) => ({ ids, key: current.key + 1 }));
      setSharePanel("share");
    }, OVERLAY_EXIT_MS);
  }

  function askRevoke() {
    if (!openView) return;
    setDetailOpen(false);
    setRevokeId(openView.share.id);
    setRevokeOpen(true);
  }

  async function confirmRevoke() {
    if (!revokeView) return;
    const { title } = shareHeading(revokeDocuments);
    await revoke(revokeView);
    toast.success("Link revoked", { description: `${title} moved to History.` });
  }

  async function retryStatus() {
    setRetrying(true);
    await refresh();
    setRetrying(false);
  }

  function onTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const index = TABS.findIndex((item) => item.value === tab);
    const nextIndex =
      event.key === "Home" ? 0 : event.key === "End" ? TABS.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + TABS.length) % TABS.length;
    const next = TABS[nextIndex].value;
    setTab(next);
    tabRefs.current[next]?.focus();
  }

  return (
    <div className="space-y-5 md:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ShareStats views={views} now={now} />
        <Button className="h-11 md:h-9" onClick={openPicker}>
          <Share2 aria-hidden />
          Choose documents
        </Button>
      </div>

      {serverState === "error" && (
        <div role="status" className="flex items-center gap-3 rounded-xl border bg-card py-2 pr-2 pl-4 shadow-card">
          <CloudOff className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <p className="min-w-0 flex-1 text-sm text-muted-foreground">
            {serverError ?? "Couldn't check link status."} Showing what&apos;s saved in your vault.
          </p>
          <Button variant="ghost" className="h-11 shrink-0 md:h-8" onClick={retryStatus} disabled={retrying}>
            <RotateCw className={cn(retrying && "motion-safe:animate-spin")} aria-hidden />
            Retry
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="tablist" aria-label="Link status" className="inline-flex w-full rounded-lg border bg-card p-0.5 sm:w-auto">
          {TABS.map(({ value, label }) => {
            const selected = tab === value;
            return (
              <button
                key={value}
                ref={(node) => {
                  tabRefs.current[value] = node;
                }}
                id={tabId(value)}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={PANEL_ID}
                tabIndex={selected ? 0 : -1}
                onClick={() => setTab(value)}
                onKeyDown={onTabKeyDown}
                className={cn(
                  "flex h-11 flex-1 items-center justify-center gap-1.5 rounded-md px-3.5 text-sm outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring sm:flex-none md:h-8",
                  selected ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {label}
                <span className={cn("font-mono text-xs tabular-nums", selected ? "text-background/70" : "text-muted-foreground")}>
                  {counts[value]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search links"
            aria-label="Search shared links"
            className="h-11 bg-card pr-11 pl-9 md:pr-9 text-base md:h-9 md:text-sm [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute top-1/2 right-0 size-11 -translate-y-1/2 text-muted-foreground md:right-1 md:size-7"
            >
              <X aria-hidden />
            </Button>
          )}
        </div>
      </div>

      <div id={PANEL_ID} role="tabpanel" aria-labelledby={tabId(tab)} aria-busy={serverState === "loading" || undefined}>
        {visible.length === 0 ? (
          q ? (
            <SharedEmptyState variant="no-results" query={query.trim()} onClear={() => setQuery("")} />
          ) : (
            tab === "active" ? <SharedEmptyState variant="active" onChoose={openPicker} /> : <SharedEmptyState variant="history" />
          )
        ) : (
          <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-card">
            {visible.map(({ view, documents }) => (
              <ShareRow
                key={view.share.id}
                view={view}
                documents={documents}
                now={now}
                onOpen={() => {
                  setOpenId(view.share.id);
                  setDetailOpen(true);
                }}
              />
            ))}
          </ul>
        )}
      </div>

      <ShareDetailSheet
        view={openView}
        documents={openSubjects.documents}
        hrefs={openSubjects.hrefs}
        now={now}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        onRevoke={askRevoke}
      />
      <RevokeShareDialog
        share={revokeView?.share ?? null}
        documents={revokeDocuments}
        open={revokeOpen}
        onOpenChange={setRevokeOpen}
        onConfirm={confirmRevoke}
      />
      <DocumentPicker
        key={`pick-${picked.key}`}
        documents={vault.documents}
        open={sharePanel === "pick"}
        onOpenChange={(isOpen) => !isOpen && setSharePanel(null)}
        onPick={startShare}
      />
      {shareDocs.length > 0 && (
        <ShareDocumentSheet
          key={`share-${picked.key}`}
          documents={shareDocs}
          open={sharePanel === "share"}
          onOpenChange={(isOpen) => !isOpen && setSharePanel(null)}
        />
      )}
    </div>
  );
}
