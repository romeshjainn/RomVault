"use client";

import { useId, useMemo, useState } from "react";
import { Check, Link2, Search, SearchX, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { plural } from "@/lib/format";
import { useVaultSync } from "@/lib/vault-store";
import {
  collectionMeta,
  describeItem,
  LINKABLE_COLLECTIONS,
  MAX_LINKS,
  refKey,
  type ItemRef,
  type LinkableCollection,
  type RelationOwner,
} from "@/lib/relations";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { FormOverlay } from "@/components/common/form-overlay";
import { useLinkableState, useRelations } from "@/components/relations/use-relations";

type LinkItemsPickerProps = {
  item: RelationOwner;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  collections?: readonly LinkableCollection[];
};

type Candidate = { ref: ItemRef; key: string; title: string; subtitle: string; haystack: string };

type Filter = LinkableCollection | "all";

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function LinkItemsPicker({ item, open, onOpenChange, title = "Link items", collections = LINKABLE_COLLECTIONS }: LinkItemsPickerProps) {
  const formId = useId();
  const listId = useId();
  const state = useLinkableState();
  const { phase } = useVaultSync();
  const { related, linkCount, link } = useRelations(item);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const selfKey = refKey(item);
  const existing = useMemo(() => new Map(related.map((entry) => [entry.key, entry])), [related]);

  const candidates = useMemo(() => {
    const list: Candidate[] = [];
    for (const collection of collections) {
      for (const entry of state[collection]) {
        const ref: ItemRef = { collection, id: entry.id };
        const key = refKey(ref);
        if (key === selfKey) continue;
        const { title: name, subtitle } = describeItem(state, collection, entry);
        const kind = collectionMeta[collection].singular;
        const detail = !subtitle ? capitalize(kind) : subtitle.toLowerCase() === kind ? subtitle : `${subtitle} · ${capitalize(kind)}`;
        list.push({ ref, key, title: name, subtitle: detail, haystack: `${name} ${subtitle} ${collectionMeta[collection].label}`.toLowerCase() });
      }
    }
    return list;
  }, [state, collections, selfKey]);

  const available = useMemo(() => LINKABLE_COLLECTIONS.filter((c) => candidates.some((entry) => entry.ref.collection === c)), [candidates]);
  const activeFilter: Filter = filter !== "all" && !available.includes(filter) ? "all" : filter;
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visible = candidates.filter(
    (entry) => (activeFilter === "all" || entry.ref.collection === activeFilter) && tokens.every((token) => entry.haystack.includes(token))
  );

  const remaining = Math.max(0, MAX_LINKS - linkCount);
  const atLimit = selected.length >= remaining;

  const reset = () => {
    setQuery("");
    setFilter("all");
    setSelected([]);
    setError(null);
  };

  const changeOpen = (next: boolean) => {
    if (!next) reset();
    onOpenChange(next);
  };

  const toggle = (key: string) => {
    setError(null);
    setSelected((current) => {
      if (current.includes(key)) return current.filter((entry) => entry !== key);
      if (current.length >= remaining) return current;
      return [...current, key];
    });
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected.length) {
      setError(remaining === 0 ? `This item already has ${MAX_LINKS} links. Unlink one to add another.` : "Select at least one item to link.");
      return;
    }
    const byKey = new Map(candidates.map((entry) => [entry.key, entry.ref]));
    const refs = selected.map((key) => byKey.get(key)).filter((ref): ref is ItemRef => Boolean(ref));
    const added = link(refs);
    if (added === 0) {
      setError("These items couldn't be linked. They may have been deleted or are already linked.");
      return;
    }
    toast.success(`Linked ${plural(added, "item")}`);
    changeOpen(false);
  };

  const loading = phase === "loading";
  const submitLabel = selected.length ? `Link ${plural(selected.length, "item")}` : "Link items";

  return (
    <FormOverlay
      open={open}
      onOpenChange={changeOpen}
      title={title}
      description="Connect related records so you can jump between them."
      formId={formId}
      submitLabel={submitLabel}
    >
      <form id={formId} onSubmit={submit} className="space-y-3" noValidate>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search your vault"
            aria-label="Search items to link"
            aria-controls={listId}
            autoComplete="off"
            className="h-11 pr-11 pl-9 md:pr-9 text-base md:h-9 md:text-sm"
          />
          {query && (
            <Button
              type="button"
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

        {available.length > 1 && (
          <div role="group" aria-label="Filter by category" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {(["all", ...available] as Filter[]).map((value) => {
              const pressed = activeFilter === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => setFilter(value)}
                  className={cn(
                    "inline-flex min-h-11 shrink-0 items-center rounded-lg border px-3 text-sm whitespace-nowrap text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:min-h-8 md:text-xs",
                    "aria-pressed:border-primary/40 aria-pressed:bg-primary/10 aria-pressed:text-foreground"
                  )}
                >
                  {value === "all" ? "All" : collectionMeta[value].label}
                </button>
              );
            })}
          </div>
        )}

        {loading ? (
          <div className="space-y-2" aria-busy="true" aria-label="Loading items">
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className="flex items-center gap-3 rounded-lg border p-3">
                <Skeleton className="size-9 rounded-lg" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-2/5" />
                  <Skeleton className="h-3 w-1/4" />
                </div>
              </div>
            ))}
          </div>
        ) : candidates.length === 0 ? (
          <div className="flex flex-col items-center rounded-xl border border-dashed bg-subtle px-6 py-10 text-center">
            <span className="flex size-10 items-center justify-center rounded-lg border bg-card text-muted-foreground">
              <Link2 className="size-5" aria-hidden />
            </span>
            <p className="mt-3 text-sm font-medium">Nothing to link yet</p>
            <p className="mt-1 max-w-xs text-xs text-muted-foreground">Add documents, accounts, cards or notes first, then connect them here.</p>
          </div>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-center rounded-xl border border-dashed bg-subtle px-6 py-10 text-center">
            <span className="flex size-10 items-center justify-center rounded-lg border bg-card text-muted-foreground">
              <SearchX className="size-5" aria-hidden />
            </span>
            <p className="mt-3 text-sm font-medium">No matches{query.trim() ? ` for “${query.trim()}”` : ""}</p>
            <p className="mt-1 text-xs text-muted-foreground">Try another name or category.</p>
            <Button
              type="button"
              variant="outline"
              className="mt-4 h-11 md:h-8"
              onClick={() => {
                setQuery("");
                setFilter("all");
              }}
            >
              Clear filters
            </Button>
          </div>
        ) : (
          <ul id={listId} className="space-y-1.5" aria-label="Items you can link">
            {visible.map((entry) => {
              const meta = collectionMeta[entry.ref.collection];
              const Icon = meta.icon;
              const relation = existing.get(entry.key);
              const checked = selected.includes(entry.key);
              const disabled = Boolean(relation) || (!checked && atLimit);
              const status = relation ? (relation.linked ? "Linked" : relation.reasons[0] ?? "Related") : null;
              return (
                <li key={entry.key}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={checked || Boolean(relation)}
                    aria-disabled={disabled}
                    onClick={() => !disabled && toggle(entry.key)}
                    className={cn(
                      "flex min-h-14 w-full items-center gap-3 rounded-lg border bg-card px-3 py-2 text-left outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring",
                      checked ? "border-primary/40 bg-primary/5" : "hover:bg-muted/60",
                      disabled && "cursor-default opacity-60 hover:bg-card"
                    )}
                  >
                    <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg bg-current/10", meta.tint)}>
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col leading-tight">
                      <span className="truncate text-sm font-medium">{entry.title}</span>
                      <span className="truncate text-xs text-muted-foreground">{entry.subtitle}</span>
                    </span>
                    {status ? (
                      <span className="shrink-0 text-xs text-muted-foreground">{status}</span>
                    ) : (
                      <span
                        aria-hidden
                        className={cn(
                          "flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors duration-150",
                          checked ? "border-primary bg-primary text-primary-foreground" : "bg-background"
                        )}
                      >
                        {checked && <Check className="size-3.5" />}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <p className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")} role={error ? "alert" : undefined} aria-live="polite">
          {error ??
            (atLimit && remaining > 0
              ? `You can link up to ${MAX_LINKS} items to one record.`
              : remaining === 0
                ? `This item already has ${MAX_LINKS} links.`
                : selected.length
                  ? `${selected.length} selected`
                  : "Select one or more items.")}
        </p>
      </form>
    </FormOverlay>
  );
}
