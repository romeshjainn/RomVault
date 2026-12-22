"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Link2, Plus, Unlink } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { usePersonalDetails } from "@/lib/personal/context";
import { relevantDocuments } from "@/lib/personal/details";
import { useVaultSync } from "@/lib/vault-store";
import { collectionMeta, groupByCollection, isItemRef, LINKABLE_COLLECTIONS, MAX_LINKS, refKey, resolveRef, type ItemRef, type LinkableCollection, type RelationOwner } from "@/lib/relations";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LinkItemsPicker } from "@/components/relations/link-items-picker";
import { useLinkableState, useRelations, type RelatedItem } from "@/components/relations/use-relations";

type RelatedItemsSectionProps = {
  item: RelationOwner;
  title?: string;
  collections?: readonly LinkableCollection[];
  onNavigate?: () => void;
  hideImplicit?: readonly LinkableCollection[];
  className?: string;
};

export function RelatedItemsSection({
  item,
  title = "Related",
  collections = LINKABLE_COLLECTIONS,
  onNavigate,
  hideImplicit,
  className,
}: RelatedItemsSectionProps) {
  const { phase } = useVaultSync();
  const { related: all, exists, linkCount, link, unlink } = useRelations(item);
  const state = useLinkableState();
  const details = usePersonalDetails();
  const related = hideImplicit ? all.filter((entry) => entry.linked || !hideImplicit.includes(entry.ref.collection)) : all;
  const [pickerOpen, setPickerOpen] = useState(false);
  const headingId = `related-${item.collection}-${item.id}`;
  const source = isItemRef(item) ? item : null;
  const self = source && resolveRef(state, source);
  const suggested =
    source && self && collections.includes("documents") && linkCount < MAX_LINKS
      ? relevantDocuments(details, source, self).filter((doc) => !all.some((entry) => entry.key === refKey(doc.ref)))
      : [];
  const SuggestedIcon = collectionMeta.documents.icon;
  const groups = groupByCollection(related);

  const handleUnlink = (entry: RelatedItem) => {
    const undo = unlink(entry.ref);
    toast.success(`Unlinked ${entry.title}`, { action: { label: "Undo", onClick: undo } });
  };

  const handleSuggested = (ref: ItemRef, name: string) => {
    if (link([ref]) > 0) toast.success(`Linked ${name}`);
  };

  const linkButton = (
    <Button variant="ghost" size="sm" onClick={() => setPickerOpen(true)} className="h-11 text-muted-foreground md:h-7">
      <Plus aria-hidden />
      Link item
    </Button>
  );

  return (
    <section aria-labelledby={headingId} className={cn("space-y-1.5", className)}>
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h3 id={headingId} className="text-sm font-semibold tracking-tight">
          {title}
          {related.length > 0 && <span className="ml-1.5 font-normal text-muted-foreground tabular-nums">{related.length}</span>}
        </h3>
        {exists && related.length > 0 && linkButton}
      </div>

      {phase === "loading" ? (
        <div className="space-y-2 rounded-lg border bg-card p-3" aria-busy="true" aria-label="Loading related items">
          {[0, 1].map((row) => (
            <div key={row} className="flex items-center gap-3">
              <Skeleton className="size-9 rounded-lg" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-2/5" />
                <Skeleton className="h-3 w-1/4" />
              </div>
            </div>
          ))}
        </div>
      ) : related.length === 0 ? (
        <div className="flex flex-col items-center rounded-lg border border-dashed bg-subtle px-4 py-6 text-center">
          <span className="flex size-9 items-center justify-center rounded-lg border bg-card text-muted-foreground">
            <Link2 className="size-4" aria-hidden />
          </span>
          <p className="mt-2 text-sm font-medium">No related items</p>
          <p className="mt-0.5 max-w-xs text-xs text-muted-foreground">
            Link accounts, cards, documents or notes that belong together.
          </p>
          {exists && (
            <Button variant="outline" onClick={() => setPickerOpen(true)} className="mt-3 h-11 md:h-8">
              <Plus aria-hidden />
              Link item
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {groups.map((group) => (
            <div key={group.collection} className="space-y-1">
              <h4 className="text-xs text-muted-foreground">{group.label}</h4>
              <ul className="divide-y rounded-lg border bg-card">
                {group.items.map((entry) => {
                  const Icon = entry.icon;
                  const detail = entry.reasons.length ? entry.reasons.join(" · ") : entry.subtitle;
                  return (
                    <li key={entry.key} className="group/related flex items-center gap-1 pr-1">
                      <Link
                        href={entry.href}
                        onClick={onNavigate}
                        className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2 outline-none transition-colors duration-150 hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                      >
                        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg bg-current/10", entry.tint)}>
                          <Icon className="size-4" aria-hidden />
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col leading-tight">
                          <span className="truncate text-sm font-medium">{entry.title}</span>
                          {detail && <span className="truncate text-xs text-muted-foreground">{detail}</span>}
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      </Link>
                      {entry.linked && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleUnlink(entry)}
                          aria-label={`Unlink ${entry.title}`}
                          title="Unlink"
                          className="size-11 shrink-0 text-muted-foreground hover:text-foreground md:size-8 md:pointer-coarse:size-11 md:pointer-fine:opacity-0 md:group-hover/related:opacity-100 md:focus-visible:opacity-100"
                        >
                          <Unlink aria-hidden />
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}

      {phase !== "loading" && suggested.length > 0 && (
        <div className="space-y-1 pt-1.5">
          <h4 className="text-xs text-muted-foreground">Suggested from your documents</h4>
          <ul className="divide-y rounded-lg border border-dashed">
            {suggested.map((doc) => (
              <li key={doc.ref.id} className="flex min-h-14 items-center gap-3 px-3 py-2">
                <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg bg-current/10", collectionMeta.documents.tint)}>
                  <SuggestedIcon className="size-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{doc.title}</span>
                <Button
                  variant="outline"
                  aria-label={`Link ${doc.title}`}
                  onClick={() => handleSuggested(doc.ref, doc.title)}
                  className="h-11 shrink-0 md:h-8"
                >
                  Link
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {exists && <LinkItemsPicker item={item} open={pickerOpen} onOpenChange={setPickerOpen} collections={collections} />}
    </section>
  );
}
