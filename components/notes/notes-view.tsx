"use client";

import { SectionHeading } from "@/components/common/section-heading";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { NotebookPen, Plus, SearchX } from "lucide-react";
import { toast } from "sonner";
import type { NoteItem } from "@/lib/types";
import { newId, nowIso } from "@/lib/format";
import {
  categoriesByUse,
  domainOf,
  filterNotes,
  normalizeUrl,
  noteSorts,
  noteTypes,
  noteViews,
  sortNotes,
  tagsByUse,
  toggleChecklistItem,
  viewCounts,
  type NoteSort,
  type NoteTypeFilter,
  type NoteView,
} from "@/lib/notes";
import { useVault, useTrackAccess } from "@/lib/vault-store";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/common/empty-state";
import { NotesList } from "@/components/notes/notes-list";
import { NotesTabs } from "@/components/notes/notes-tabs";
import { NotesOverlays, type FormState } from "@/components/notes/notes-overlays";
import { toastWithUndo } from "@/components/common/undo-toast";
import { NotesToolbar } from "@/components/notes/notes-toolbar";
import { NotesViewEmpty } from "@/components/notes/notes-view-empty";
import { QuickCapture } from "@/components/notes/quick-capture";
import { useNoteFiltersUrl } from "@/components/notes/use-note-filters-url";

type NotesViewProps = { initialId?: string; startAdding?: boolean };

function withFlag(note: NoteItem, key: "favorite" | "archived", on: boolean): NoteItem {
  const next = { ...note };
  if (on) next[key] = true;
  else delete next[key];
  return next;
}

export function NotesView({ initialId, startAdding }: NotesViewProps) {
  const { notes, actions } = useVault();
  const [query, setQuery] = useState("");
  const [view, setView] = useState<NoteView>("all");
  const [type, setType] = useState<NoteTypeFilter>("all");
  const [sort, setSort] = useState<NoteSort>("updated");
  const [tag, setTag] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [selected, setSelected] = useState({ id: initialId ?? null, open: Boolean(initialId) });
  const [form, setForm] = useState<FormState>({ open: Boolean(startAdding), key: 0 });
  const [link, setLink] = useState({ initialId, startAdding });

  if (link.initialId !== initialId || link.startAdding !== startAdding) {
    setLink({ initialId, startAdding });
    if (initialId && initialId !== link.initialId) setSelected({ id: initialId, open: true });
    if (startAdding && !link.startAdding) setForm((current) => ({ open: true, key: current.key + 1 }));
  }

  const checkedLink = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!initialId || checkedLink.current === initialId) return;
    checkedLink.current = initialId;
    if (!notes.some((note) => note.id === initialId)) toast.error("That note isn't in your vault anymore");
  }, [initialId, notes]);

  const filtersHash = useNoteFiltersUrl({ view, type, tag, category }, (saved) => {
    setView(saved.view);
    setType(saved.type);
    setTag(saved.tag);
    setCategory(saved.category);
  });

  const router = useRouter();
  const linkConsumed = Boolean(initialId || startAdding) && !selected.open && !form.open;
  useEffect(() => {
    if (linkConsumed) router.replace(`/notes${filtersHash}`, { scroll: false });
  }, [linkConsumed, router, filtersHash]);

  useTrackAccess("notes", selected.id, selected.open);
  const active = useMemo(() => notes.filter((note) => !note.archived), [notes]);
  const allTags = useMemo(() => tagsByUse(active), [active]);
  const allCategories = useMemo(() => categoriesByUse(active), [active]);
  const counts = useMemo(() => viewCounts(notes), [notes]);

  const filtersActive = Boolean(query.trim()) || type !== "all" || tag !== null || category !== null;
  const orderKey = JSON.stringify([query, view, type, tag, category, sort, notes.length]);
  const [held, setHeld] = useState<{ key: string; times: Record<string, string> }>({ key: orderKey, times: {} });
  if (held.key !== orderKey) setHeld({ key: orderKey, times: {} });
  const results = useMemo(() => {
    const matching = filterNotes(notes, { query, view, type, tag, category });
    const live = new Map(matching.map((note) => [note.id, note]));
    const ordered = sortNotes(
      matching.map((note) => ({ ...note, updatedAt: held.times[note.id] ?? note.updatedAt })),
      sort,
      { pinnedFirst: view !== "archived" }
    );
    return ordered.map((note) => live.get(note.id) ?? note);
  }, [notes, query, view, type, tag, category, sort, held]);
  const detail = notes.find((note) => note.id === selected.id) ?? null;
  const editing = form.editingId ? notes.find((note) => note.id === form.editingId) : undefined;

  function findNote(id: string) {
    return notes.find((note) => note.id === id);
  }

  function openNew(seed?: Partial<NoteItem>) {
    setSelected((current) => ({ ...current, open: false }));
    setForm((current) => ({ open: true, key: current.key + 1, seed }));
  }

  function openEdit(id: string) {
    setSelected((current) => ({ ...current, open: false }));
    setForm((current) => ({ open: true, key: current.key + 1, editingId: id }));
  }

  function togglePin(id: string) {
    const note = findNote(id);
    if (!note) return;
    actions.save("notes", { ...note, pinned: !note.pinned });
    toast.success(note.pinned ? "Unpinned" : "Pinned to top");
  }

  function toggleFavorite(id: string) {
    const note = findNote(id);
    if (!note) return;
    actions.save("notes", withFlag(note, "favorite", !note.favorite));
    toast.success(note.favorite ? "Removed from favorites" : "Added to favorites");
  }

  function toggleArchive(id: string) {
    const note = findNote(id);
    if (!note) return;
    const archiving = !note.archived;
    actions.save("notes", withFlag(note, "archived", archiving));
    if (archiving) setSelected((current) => ({ ...current, open: false }));
    toast.success(archiving ? `“${note.title}” archived` : `“${note.title}” restored`, {
      action: {
        label: "Undo",
        onClick: () => actions.save("notes", withFlag(note, "archived", !archiving)),
      },
    });
  }

  function toggleChecklist(id: string, itemId: string) {
    const note = findNote(id);
    if (!note) return;
    setHeld((current) => ({ ...current, times: { [id]: note.updatedAt, ...current.times } }));
    actions.save("notes", toggleChecklistItem(note, itemId, nowIso()));
  }

  function applyOrganiser(note: NoteItem, apply: () => void) {
    setView(note.archived ? "archived" : "all");
    setQuery("");
    apply();
    setSelected((current) => ({ ...current, open: false }));
  }

  function capture(value: string, isUrl: boolean, skipped: string[]) {
    const url = isUrl ? normalizeUrl(value) : undefined;
    const firstLine = value.split("\n", 1)[0].trim();
    const chars = [...firstLine];
    const long = chars.length > 60;
    const hasMore = long || firstLine !== value;
    const now = nowIso();
    const note: NoteItem = {
      id: newId("nt"),
      type: url ? "link" : "note",
      title: url ? domainOf(url) : long ? `${chars.slice(0, 57).join("")}…` : firstLine,
      ...(!url && hasMore ? { content: value } : {}),
      ...(url ? { url } : {}),
      ...(category && !skipped.includes(`category:${category}`) ? { category } : {}),
      ...(view === "favorites" && !skipped.includes(`view:${view}`) ? { favorite: true } : {}),
      tags: tag && !skipped.includes(`tag:${tag}`) ? [tag] : [],
      pinned: view === "pinned" && !skipped.includes(`view:${view}`),
      createdAt: now,
      updatedAt: now,
    };
    actions.save("notes", note);
    if (view === "archived") setView("all");
    toast.success(`${noteTypes[note.type].label} added`, { action: { label: "Edit", onClick: () => openEdit(note.id) } });
  }

  function handleCreate(note: NoteItem) {
    actions.save("notes", note);
    setForm((current) => ({ ...current, open: false }));
    if (view === "archived") setView("all");
    toast.success(`${noteTypes[note.type].label} added`, { action: { label: "Open", onClick: () => setSelected({ id: note.id, open: true }) } });
  }

  function handleUpdate(note: NoteItem) {
    setHeld((current) => ({ ...current, times: Object.fromEntries(Object.entries(current.times).filter(([id]) => id !== note.id)) }));
    actions.save("notes", note);
  }

  function requestDelete(note: NoteItem) {
    setSelected((current) => ({ ...current, open: false }));
    const undo = actions.remove("notes", note.id);
    toastWithUndo(`${note.title} deleted`, undo);
  }

  function resetFilters() {
    setQuery("");
    setType("all");
    setTag(null);
    setCategory(null);
  }

  const inherited = [
    ...(tag ? [{ id: `tag:${tag}`, label: `#${tag}` }] : []),
    ...(category ? [{ id: `category:${category}`, label: category }] : []),
    ...(view === "pinned" || view === "favorites" ? [{ id: `view:${view}`, label: view === "pinned" ? "Pinned" : "Favorite" }] : []),
  ];
  const isEmpty = notes.length === 0;
  const trimmed = query.trim();
  const noResultsSubject = trimmed ? `“${trimmed}”` : "these filters";
  const listTitle = filtersActive ? "Results" : view === "all" ? "All notes" : noteViews[view];
  const listMeta = view === "archived" || sort === "title" ? noteSorts[sort].meta : `${noteSorts[sort].meta}${filtersActive ? " · pinned first" : ""}`;
  const summary = [`${counts.all} saved`, counts.pinned > 0 && `${counts.pinned} pinned`, counts.archived > 0 && `${counts.archived} archived`]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="space-y-6 md:space-y-8">
      <div className="space-y-4">
        <NotesTabs />
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <SectionHeading>Notes & links</SectionHeading>
            <p className="mt-0.5 text-sm text-muted-foreground">{summary}</p>
          </div>
          {!isEmpty && (
            <Button className="max-md:hidden h-11 px-3 md:h-9" onClick={() => openNew()} aria-label="New note">
              <Plus aria-hidden />
              <span className="hidden sm:inline">New note</span>
            </Button>
          )}
        </div>

        <QuickCapture inherited={inherited} onCapture={capture} />

        {!isEmpty && (
          <NotesToolbar
            query={query}
            onQueryChange={setQuery}
            view={view}
            onViewChange={setView}
            viewCounts={counts}
            type={type}
            onTypeChange={setType}
            sort={sort}
            onSortChange={setSort}
            tags={allTags}
            activeTag={tag}
            onTagChange={setTag}
            categories={allCategories}
            activeCategory={category}
            onCategoryChange={setCategory}
          />
        )}
      </div>

      {isEmpty ? (
        <EmptyState
          icon={NotebookPen}
          title="Your notes start here"
          description="Jot down a thought, make a checklist or paste a link to read later. Tag them and find them in seconds."
        >
          <Button className="h-11 px-4 md:h-9" onClick={() => openNew()}>
            <Plus aria-hidden />
            New note
          </Button>
        </EmptyState>
      ) : results.length > 0 ? (
        <NotesList
          notes={results}
          grouped={view === "all"}
          title={listTitle}
          meta={listMeta}
          activeTag={tag}
          onOpen={(id) => setSelected({ id, open: true })}
          onTogglePin={togglePin}
          onToggleFavorite={toggleFavorite}
          onToggleChecklist={toggleChecklist}
          onRestore={toggleArchive}
          onTagClick={(value) => setTag((current) => (current === value ? null : value))}
        />
      ) : filtersActive ? (
        <EmptyState
          icon={SearchX}
          title={`Nothing ${view === "all" ? "" : `in ${noteViews[view]} `}matches ${noResultsSubject}`}
          description="Try a different word, a tag, a site name or a checklist item."
        >
          <Button variant="outline" className="h-11 px-4 md:h-9" onClick={resetFilters}>
            Clear search and filters
          </Button>
          {view !== "all" && (
            <Button variant="ghost" className="h-11 px-4 md:h-9" onClick={() => setView("all")}>
              Search all notes
            </Button>
          )}
        </EmptyState>
      ) : (
        <NotesViewEmpty
          view={view}
          archivedCount={counts.archived}
          onShowAll={() => setView("all")}
          onShowArchived={() => setView("archived")}
          onNew={() => openNew()}
        />
      )}

      <NotesOverlays
        detail={detail}
        detailOpen={selected.open && detail !== null}
        onDetailOpenChange={(open) => setSelected((current) => ({ ...current, open }))}
        onEdit={openEdit}
        onRequestDelete={requestDelete}
        onTogglePin={togglePin}
        onToggleFavorite={toggleFavorite}
        onToggleArchive={toggleArchive}
        onToggleChecklist={toggleChecklist}
        onTagApply={(value, note) => applyOrganiser(note, () => setTag(value))}
        onCategoryApply={(value, note) => applyOrganiser(note, () => setCategory(value))}
        form={form}
        editing={editing}
        allTags={allTags}
        allCategories={allCategories}
        onFormOpenChange={(open) => setForm((current) => ({ ...current, open }))}
        onCreate={handleCreate}
        onUpdate={handleUpdate}
      />
    </div>
  );
}
