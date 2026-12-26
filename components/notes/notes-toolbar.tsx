"use client";

import { useState } from "react";
import { Archive, ArrowDownUp, ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  noteSortIds,
  noteSorts,
  noteTypeIds,
  noteTypes,
  noteViewIds,
  noteViews,
  type NoteSort,
  type NoteTypeFilter,
  type NoteView,
} from "@/lib/notes";
import { Button } from "@/components/ui/button";
import { Count } from "@/components/common/count";
import { SearchField } from "@/components/common/search-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FilterGroup } from "@/components/notes/filter-group";

type NotesToolbarProps = {
  query: string;
  onQueryChange: (query: string) => void;
  view: NoteView;
  onViewChange: (view: NoteView) => void;
  viewCounts: Record<NoteView, number>;
  type: NoteTypeFilter;
  onTypeChange: (type: NoteTypeFilter) => void;
  sort: NoteSort;
  onSortChange: (sort: NoteSort) => void;
  tags: string[];
  activeTag: string | null;
  onTagChange: (tag: string | null) => void;
  categories: string[];
  activeCategory: string | null;
  onCategoryChange: (category: string | null) => void;
};

const QUICK_VIEWS = noteViewIds.filter((id) => id !== "archived");
const FILTER_PANEL_ID = "notes-filter-panel";

export function NotesToolbar({
  query,
  onQueryChange,
  view,
  onViewChange,
  viewCounts,
  type,
  onTypeChange,
  sort,
  onSortChange,
  tags,
  activeTag,
  onTagChange,
  categories,
  activeCategory,
  onCategoryChange,
}: NotesToolbarProps) {
  const [panelOpen, setPanelOpen] = useState(false);
  const activeCount = [type !== "all", sort !== "updated", view === "archived", activeCategory !== null, activeTag !== null].filter(Boolean).length;

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <SearchField shortcut value={query} onValueChange={onQueryChange} placeholder="Search notes" aria-label="Search notes" containerClassName="min-w-0 flex-1" />
        <Button
          variant="outline"
          aria-expanded={panelOpen}
          aria-controls={FILTER_PANEL_ID}
          onClick={() => setPanelOpen((open) => !open)}
          className="h-11 gap-1.5 bg-card px-3 md:h-9"
        >
          <SlidersHorizontal aria-hidden />
          Filter
          {activeCount > 0 && (
            <Count variant="pill" tone="primary">
              {activeCount}
              <span className="sr-only"> on</span>
            </Count>
          )}
          <ChevronDown className={cn("transition-transform duration-150 motion-reduce:transition-none", panelOpen && "rotate-180")} aria-hidden />
        </Button>
      </div>

      <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
        <div role="radiogroup" aria-label="Show" className="flex w-max gap-1 rounded-lg bg-muted p-1">
          {QUICK_VIEWS.map((id) => {
            const active = view === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onViewChange(id)}
                className={cn(
                  "flex h-11 items-center gap-1.5 rounded-md px-3 text-sm whitespace-nowrap outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring md:h-8 md:px-2.5",
                  active ? "bg-card font-medium text-foreground shadow-card" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {noteViews[id]}
                <Count>{viewCounts[id]}</Count>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 empty:hidden">
        {activeCategory && (
          <Button
            variant="secondary"
            onClick={() => onCategoryChange(null)}
            aria-label={`Remove category filter ${activeCategory}`}
            className="h-11 gap-1 px-3 md:h-9"
          >
            {activeCategory}
            <X aria-hidden />
          </Button>
        )}

        {view === "archived" && !panelOpen && (
          <Button variant="secondary" onClick={() => onViewChange("all")} aria-label="Stop showing archived notes" className="h-11 gap-1 px-3 md:h-9">
            Archived
            <X aria-hidden />
          </Button>
        )}

        {activeTag && (
          <Button variant="secondary" onClick={() => onTagChange(null)} aria-label={`Remove tag filter ${activeTag}`} className="h-11 gap-1 px-3 md:h-9">
            #{activeTag}
            <X aria-hidden />
          </Button>
        )}
      </div>

      {panelOpen && (
        <div id={FILTER_PANEL_ID} className="space-y-3 rounded-xl border bg-card p-3 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150">
          <div className="flex flex-wrap gap-2">
            <Select value={type} onValueChange={(value) => onTypeChange(value as NoteTypeFilter)}>
              <SelectTrigger aria-label="Filter by type" className="h-11! bg-card text-base md:h-9! md:text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                {noteTypeIds.map((id) => (
                  <SelectItem key={id} value={id}>
                    {noteTypes[id].plural}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={sort} onValueChange={(value) => onSortChange(value as NoteSort)}>
              <SelectTrigger aria-label="Sort by" className="h-11! bg-card text-base md:h-9! md:text-sm">
                <ArrowDownUp className="text-muted-foreground" aria-hidden />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {noteSortIds.map((id) => (
                  <SelectItem key={id} value={id}>
                    {noteSorts[id].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              variant={view === "archived" ? "secondary" : "outline"}
              aria-pressed={view === "archived"}
              onClick={() => onViewChange(view === "archived" ? "all" : "archived")}
              className="h-11 gap-1.5 px-3 md:h-9"
            >
              <Archive aria-hidden />
              Archived
              <Count>{viewCounts.archived}</Count>
            </Button>
          </div>
          {categories.length > 0 && (
            <FilterGroup
              label="Categories"
              items={categories}
              active={activeCategory}
              onChange={onCategoryChange}
              render={(category) => category}
            />
          )}
          {tags.length > 0 && <FilterGroup label="Tags" items={tags} active={activeTag} onChange={onTagChange} render={(tag) => `#${tag}`} />}
        </div>
      )}
    </div>
  );
}
