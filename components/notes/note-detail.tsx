"use client";

import { SectionHeading } from "@/components/common/section-heading";
import { useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Lock,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Star,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { NoteItem } from "@/lib/types";
import { formatDateTime } from "@/lib/format";
import { checklistProgress, noteTypes } from "@/lib/notes";
import { useCopy } from "@/lib/use-copy";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CopyField } from "@/components/common/copy-field";
import { DetailAccordion, DetailAccordionSection } from "@/components/common/detail-accordion";
import { DetailOverlay } from "@/components/common/detail-overlay";
import { RelatedItemsSection } from "@/components/relations/related-items-section";
import { ChecklistView } from "@/components/notes/checklist-view";
import { LinkPreview } from "@/components/notes/link-preview";
import { LinkedText } from "@/components/notes/linked-text";
import { NoteTypeChip } from "@/components/notes/note-type-chip";
import { normalizeUrl } from "@/lib/validation/url";

type NoteDetailProps = {
  note: NoteItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
  onTogglePin: () => void;
  onToggleFavorite: () => void;
  onToggleArchive: () => void;
  onToggleChecklist: (itemId: string) => void;
  onTagClick: (tag: string) => void;
  onCategoryClick: (category: string) => void;
};

export function NoteDetail({
  note: current,
  open,
  onOpenChange,
  onEdit,
  onDelete,
  onTogglePin,
  onToggleFavorite,
  onToggleArchive,
  onToggleChecklist,
  onTagClick,
  onCategoryClick,
}: NoteDetailProps) {
  const link = useCopy();
  const text = useCopy();
  const [shown, setShown] = useState(current);

  if (current && current !== shown) setShown(current);

  const note = current ?? shown;
  if (!note) return null;

  const isLink = note.type === "link" && Boolean(note.url);
  const checklist = note.checklist ?? [];
  const progress = checklistProgress(checklist);
  const typeLabel = noteTypes[note.type].label;

  return (
    <DetailOverlay
      open={open}
      onOpenChange={onOpenChange}
      header={<NoteTypeChip type={note.type} size="lg" className="mb-2" />}
      title={note.title}
      description={[typeLabel, note.category, note.archived && "Archived"].filter(Boolean).join(" · ")}
      footer={
        <>
          <Button variant="outline" className="h-11 flex-1 md:h-9" onClick={onEdit}>
            <Pencil aria-hidden />
            Edit
          </Button>
          {note.archived ? (
            <Button variant="outline" className="h-11 flex-1 md:h-9" onClick={onToggleArchive}>
              <ArchiveRestore aria-hidden />
              Restore
            </Button>
          ) : (
            <Button variant="outline" className="h-11 flex-1 md:h-9" aria-pressed={note.pinned} onClick={onTogglePin}>
              {note.pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}
              {note.pinned ? "Unpin" : "Pin"}
            </Button>
          )}
          <Button
            variant="outline"
            size="icon"
            className="size-11 md:size-9"
            aria-pressed={Boolean(note.favorite)}
            aria-label={note.favorite ? "Remove from favorites" : "Add to favorites"}
            onClick={onToggleFavorite}
          >
            <Star className={cn(note.favorite && "fill-current")} aria-hidden />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" className="size-11 md:size-9" aria-label="More actions">
                <MoreHorizontal aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onToggleArchive}>
                {note.archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
                {note.archived ? "Restore from archive" : "Archive"}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                <Trash2 aria-hidden />
                Delete {typeLabel.toLowerCase()}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      }
    >
      <div className="space-y-5">
        {note.archived && (
          <p className="flex items-center gap-2 rounded-lg border bg-subtle px-3 py-2.5 text-xs text-muted-foreground">
            <Archive className="size-3.5 shrink-0" aria-hidden />
            Archived. It stays searchable in the Archived view.
          </p>
        )}

        {isLink && (
          <section className="space-y-2" aria-label="Link">
            <LinkPreview note={note} size="lg" className="bg-card" />
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" className="h-11 md:h-9" asChild>
                <a href={normalizeUrl(note.url ?? "") ?? undefined} target="_blank" rel="noopener noreferrer">
                  <ExternalLink aria-hidden />
                  Open link
                </a>
              </Button>
              <Button variant="outline" className="h-11 md:h-9" onClick={() => link.copy(note.url ?? "", "Link")}>
                {link.copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                Copy link
              </Button>
            </div>
          </section>
        )}

        {note.content && (
          <section className="space-y-1.5">
            <div className="flex min-h-8 items-center justify-between gap-2">
              <SectionHeading level={3}>{isLink ? "Why you saved it" : "Text"}</SectionHeading>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => text.copy(note.content ?? "", "Text")}
                className="h-11 text-muted-foreground md:h-7"
              >
                {text.copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                Copy
              </Button>
            </div>
            <div className="rounded-lg border bg-card p-3 md:p-4">
              <LinkedText text={note.content} className="max-w-prose text-sm leading-relaxed" />
            </div>
          </section>
        )}

        {checklist.length > 0 && (
          <section className="space-y-1.5">
            <div className="flex min-h-8 items-center justify-between gap-2">
              <SectionHeading level={3}>Checklist</SectionHeading>
              <p className="font-mono text-xs text-muted-foreground tabular-nums">
                {progress.done}/{progress.total} done
              </p>
            </div>
            <div className="rounded-lg border bg-card p-1.5">
              <ChecklistView items={checklist} onToggle={onToggleChecklist} label="Checklist" />
            </div>
          </section>
        )}

        {(note.tags.length > 0 || note.category) && (
          <section className="space-y-1.5">
            <SectionHeading level={3} className="min-h-8">{note.category && note.tags.length > 0 ? "Category and tags" : note.category ? "Category" : "Tags"}</SectionHeading>
            <ul className="flex flex-wrap gap-1.5">
              {note.category && (
                <li>
                  <button
                    type="button"
                    onClick={() => onCategoryClick(note.category ?? "")}
                    aria-label={`Show everything in ${note.category}`}
                    className="inline-flex h-11 items-center rounded-md border bg-muted px-2.5 text-xs font-medium outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:h-7"
                  >
                    {note.category}
                  </button>
                </li>
              )}
              {note.tags.map((tag) => (
                <li key={tag}>
                  <button
                    type="button"
                    onClick={() => onTagClick(tag)}
                    aria-label={`Show everything tagged ${tag}`}
                    className="inline-flex h-11 items-center rounded-md border bg-card px-2.5 text-xs text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:h-7"
                  >
                    #{tag}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <RelatedItemsSection item={{ collection: "notes", id: note.id }} onNavigate={() => onOpenChange(false)} />

        <DetailAccordion>
          <DetailAccordionSection value="dates" title="Dates" icon={Clock}>
            <dl className="divide-y">
              <CopyField label="Last edited" value={formatDateTime(note.updatedAt)} copyable={false} />
              <CopyField label="Created" value={formatDateTime(note.createdAt)} copyable={false} />
            </dl>
          </DetailAccordionSection>
        </DetailAccordion>

        <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          <Lock className="size-3.5" aria-hidden />
          Encrypted and stored only in your vault
        </p>
      </div>
    </DetailOverlay>
  );
}
