import { Archive, ArchiveRestore, Pin, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import type { NoteItem } from "@/lib/types";
import { formatRelative } from "@/lib/format";
import { checklistProgress, noteTypes } from "@/lib/notes";
import { Button } from "@/components/ui/button";
import { ChecklistView } from "@/components/notes/checklist-view";
import { LinkPreview } from "@/components/notes/link-preview";
import { plainNoteText } from "@/components/notes/note-markup";
import { NoteTypeChip } from "@/components/notes/note-type-chip";

type NoteCardProps = {
  note: NoteItem;
  activeTag?: string | null;
  onOpen: () => void;
  onTogglePin: () => void;
  onToggleFavorite: () => void;
  onToggleChecklist: (itemId: string) => void;
  onRestore: () => void;
  onTagClick: (tag: string) => void;
};

const CHECKLIST_LIMIT = 2;
const TAG_LIMIT = 2;
const idleAction = "text-muted-foreground/60";
const iconButton = "relative z-10 size-11 text-muted-foreground hover:text-foreground md:size-8 md:pointer-coarse:size-11";

export function NoteCard({ note, activeTag, onOpen, onTogglePin, onToggleFavorite, onToggleChecklist, onRestore, onTagClick }: NoteCardProps) {
  const checklist = note.checklist ?? [];
  const progress = checklistProgress(checklist);
  const meta = [noteTypes[note.type].label, note.category].filter(Boolean).join(" · ");

  return (
    <article className="group relative flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 shadow-card transition-colors duration-150 hover:border-foreground/15">
      <div className="flex items-center gap-2.5">
        <NoteTypeChip type={note.type} />
        <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
          {meta}
          {note.archived && (
            <span className="ml-1.5 inline-flex items-center gap-1">
              <Archive className="size-3" aria-hidden />
              Archived
            </span>
          )}
        </p>
        {note.archived ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Restore ${note.title}`}
            onClick={onRestore}
            className={cn(iconButton, "-my-1.5 -mr-2")}
          >
            <ArchiveRestore aria-hidden />
          </Button>
        ) : (
          <div className="-my-1.5 -mr-2 flex items-center">
            <Button
              variant="ghost"
              size="icon"
              aria-pressed={Boolean(note.favorite)}
              aria-label={note.favorite ? `Remove ${note.title} from favorites` : `Add ${note.title} to favorites`}
              onClick={onToggleFavorite}
              className={cn(iconButton, note.favorite ? "text-foreground" : idleAction)}
            >
              <Star className={cn(note.favorite && "fill-current")} aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-pressed={note.pinned}
              aria-label={note.pinned ? `Unpin ${note.title}` : `Pin ${note.title}`}
              onClick={onTogglePin}
              className={cn(iconButton, note.pinned ? "text-foreground" : idleAction)}
            >
              <Pin className={cn(note.pinned && "fill-current")} aria-hidden />
            </Button>
          </div>
        )}
      </div>

      <div className="space-y-1">
        <h3>
          <button
            type="button"
            onClick={onOpen}
            className="text-left text-sm font-semibold tracking-tight break-words outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {note.title}
          </button>
        </h3>
        {note.content && <p className="line-clamp-2 text-sm break-words whitespace-pre-line text-muted-foreground">{plainNoteText(note.content)}</p>}
      </div>

      {checklist.length > 0 && (
        <div className="relative z-10 -mx-1 space-y-1">
          <ChecklistView items={checklist} onToggle={onToggleChecklist} limit={CHECKLIST_LIMIT} label={`Checklist for ${note.title}`} />
          <p className="px-1 font-mono text-xs text-muted-foreground tabular-nums">
            {progress.done}/{progress.total} done
          </p>
        </div>
      )}

      {note.type === "link" && note.url && <LinkPreview note={note} />}

      <div className="flex items-end justify-between gap-3">
        {note.tags.length > 0 ? (
          <ul className="flex min-w-0 flex-wrap gap-1.5" aria-label="Tags">
            {note.tags.slice(0, TAG_LIMIT).map((tag) => (
              <li key={tag}>
                <button
                  type="button"
                  onClick={() => onTagClick(tag)}
                  aria-pressed={activeTag === tag}
                  className={cn(
                    "relative z-10 inline-flex h-11 items-center rounded-md px-2 text-xs outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring md:h-6 md:px-1.5 md:pointer-coarse:h-11",
                    activeTag === tag ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"
                  )}
                >
                  #{tag}
                </button>
              </li>
            ))}
            {note.tags.length > TAG_LIMIT && (
              <li className="self-center text-xs text-muted-foreground">
                +{note.tags.length - TAG_LIMIT}
                <span className="sr-only"> more tags</span>
              </li>
            )}
          </ul>
        ) : (
          <span />
        )}
        <time dateTime={note.updatedAt} className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {formatRelative(note.updatedAt)}
        </time>
      </div>
    </article>
  );
}
