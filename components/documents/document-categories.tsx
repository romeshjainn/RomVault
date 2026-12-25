"use client";

import { CircleDashed, Clock, Files, Star, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { documentTypes } from "@/lib/document-types";
import type { DocumentFilter } from "@/components/documents/document-toolbar";

type DocumentCategoriesProps = {
  filter: DocumentFilter;
  counts: Record<DocumentFilter, number>;
  complete?: Partial<Record<DocumentFilter, number>>;
  onFilterChange: (filter: DocumentFilter) => void;
  className?: string;
};

type Entry = { id: DocumentFilter; label: string; icon: LucideIcon; tint?: string };

const library: Entry[] = [
  { id: "all", label: "All", icon: Files },
  { id: "favorites", label: "Favorites", icon: Star },
];

const attention: Entry[] = [
  { id: "attention", label: "Due soon", icon: Clock, tint: "text-warning" },
  { id: "expired", label: "Expired", icon: TriangleAlert, tint: "text-destructive" },
  { id: "incomplete", label: "Missing info", icon: CircleDashed },
];

export function DocumentCategories({ filter, counts, complete, onFilterChange, className }: DocumentCategoriesProps) {
  const visible = (entry: Entry) => entry.id === "all" || counts[entry.id] > 0 || filter === entry.id;
  const sections: { title: string; entries: Entry[] }[] = [
    { title: "Library", entries: library.filter(visible) },
    { title: "Needs attention", entries: attention.filter(visible) },
    {
      title: "Document types",
      entries: documentTypes
        .map((type) => ({ id: type.id, label: type.label, icon: type.icon, tint: type.tint }))
        .filter(visible),
    },
  ].filter((section) => section.entries.length > 0);

  return (
    <nav
      aria-label="Document categories"
      className={cn(
        "-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0 lg:flex-col lg:gap-6 lg:overflow-visible",
        className
      )}
    >
      {sections.map((section) => (
        <div key={section.title} role="group" aria-label={section.title} className="contents lg:block">
          <p className="mb-1.5 px-3 text-xs font-medium text-muted-foreground max-lg:hidden">{section.title}</p>
          <div className="contents lg:flex lg:flex-col lg:gap-0.5">
            {section.entries.map((entry) => {
              const active = filter === entry.id;
              const Icon = entry.icon;
              const done = complete?.[entry.id];
              const partial = done !== undefined && done < counts[entry.id];
              return (
                <button
                  key={entry.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onFilterChange(entry.id)}
                  className={cn(
                    "flex h-11 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm whitespace-nowrap outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring md:h-9 lg:h-auto lg:min-h-9 lg:w-full lg:py-1 lg:rounded-lg lg:border-0 lg:px-3",
                    active
                      ? "border-foreground bg-foreground text-background lg:bg-muted lg:font-medium lg:text-foreground"
                      : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground lg:bg-transparent"
                  )}
                >
                  <Icon aria-hidden className={cn("size-4 shrink-0", !active && entry.tint, active && "lg:text-foreground")} />
                  <span className="lg:flex-1 lg:text-left">
                    {entry.label}
                    {partial && <span className="block text-xs font-normal whitespace-normal text-muted-foreground max-lg:hidden">{`${done} of ${counts[entry.id]} complete`}</span>}
                  </span>
                  <span className={cn("text-xs tabular-nums", active ? "opacity-70 lg:opacity-100 lg:text-muted-foreground" : "text-muted-foreground")}>
                    {counts[entry.id]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}
