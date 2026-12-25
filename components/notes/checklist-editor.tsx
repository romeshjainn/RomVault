"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, ListChecks, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ChecklistItem } from "@/lib/types";
import { newId } from "@/lib/format";
import { NOTE_LIMITS } from "@/lib/notes";
import { Button } from "@/components/ui/button";

type ChecklistEditorProps = {
  id: string;
  items: ChecklistItem[];
  onChange: (items: ChecklistItem[]) => void;
  error?: string;
};

export function ChecklistEditor({ id, items, onChange, error }: ChecklistEditorProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const [reordering, setReordering] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const canReorder = items.length > 1;
  const showMoves = reordering && canReorder;
  const atLimit = items.length >= NOTE_LIMITS.checklistItems;

  function focusRow(index: number) {
    requestAnimationFrame(() => {
      const inputs = listRef.current?.querySelectorAll<HTMLInputElement>("input[data-checklist-text]");
      const input = inputs?.[Math.max(0, Math.min(index, inputs.length - 1))];
      input?.focus();
      input?.setSelectionRange(input.value.length, input.value.length);
    });
  }

  function insertAfter(index: number) {
    if (atLimit) return;
    const next = [...items];
    next.splice(index + 1, 0, { id: newId("ck"), text: "", done: false });
    onChange(next);
    focusRow(index + 1);
  }

  function update(itemId: string, patch: Partial<ChecklistItem>) {
    onChange(items.map((item) => (item.id === itemId ? { ...item, ...patch } : item)));
  }

  function removeAt(index: number, focusPrevious: boolean) {
    onChange(items.filter((_, i) => i !== index));
    if (focusPrevious) focusRow(index - 1);
  }

  function move(index: number, delta: -1 | 1) {
    const next = [...items];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    onChange(next);
    setAnnouncement(`${item.text.trim() || "Item"} moved to position ${index + delta + 1} of ${next.length}`);
    requestAnimationFrame(() => {
      const buttons = listRef.current?.children[index + delta]?.querySelectorAll<HTMLButtonElement>("button[data-move]");
      const [up, down] = buttons ?? [];
      const target = delta < 0 ? up : down;
      (target?.disabled ? (delta < 0 ? down : up) : target)?.focus();
    });
  }

  const done = items.filter((item) => item.done && item.text.trim()).length;
  const total = items.filter((item) => item.text.trim()).length;

  return (
    <div className="space-y-1.5">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <p id={`${id}-label`} className="text-sm font-medium text-foreground md:text-xs md:text-muted-foreground">
          Checklist
          <span className="font-normal text-muted-foreground"> · optional</span>
        </p>
        <div className="flex items-center gap-2">
          {total > 0 && (
            <p className="font-mono text-xs text-muted-foreground tabular-nums">
              {done}/{total} done
            </p>
          )}
          {canReorder && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-pressed={showMoves}
              onClick={() => setReordering(!reordering)}
              className="h-11 text-muted-foreground hover:text-foreground md:h-7"
            >
              {showMoves ? "Done reordering" : "Reorder"}
            </Button>
          )}
        </div>
      </div>

      {items.length > 0 && (
        <ul ref={listRef} aria-labelledby={`${id}-label`} className="space-y-1" id={id}>
          {items.map((item, index) => (
            <li key={item.id} className="flex items-center gap-1">
              <button
                type="button"
                role="checkbox"
                aria-checked={item.done}
                aria-label={item.text.trim() ? `Done: ${item.text.trim()}` : "Done"}
                onClick={() => update(item.id, { done: !item.done })}
                className="group/check flex size-11 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring md:size-8"
              >
                <span
                  aria-hidden
                  className={cn(
                    "flex size-4.5 items-center justify-center rounded-sm border transition-colors duration-150 motion-reduce:transition-none",
                    item.done ? "border-success bg-success text-background" : "border-input bg-card group-hover/check:border-foreground/30"
                  )}
                >
                  {item.done && <Check className="size-3" strokeWidth={3} />}
                </span>
              </button>
              <input
                data-checklist-text
                value={item.text}
                maxLength={NOTE_LIMITS.checklistItem}
                onChange={(event) => update(item.id, { text: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    insertAfter(index);
                  } else if (event.key === "Backspace" && !item.text) {
                    event.preventDefault();
                    removeAt(index, true);
                  }
                }}
                placeholder="List item"
                aria-label={`Checklist item ${index + 1}`}
                aria-invalid={error ? true : undefined}
                autoComplete="off"
                enterKeyHint="next"
                className={cn(
                  "h-11 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-base outline-none transition-colors duration-150 placeholder:text-muted-foreground hover:border-input focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-8 md:text-sm",
                  item.done && "text-muted-foreground line-through"
                )}
              />
              {showMoves ? (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    data-move="up"
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                    aria-label={`Move ${item.text.trim() || `item ${index + 1}`} up`}
                    className="size-11 shrink-0 text-muted-foreground hover:text-foreground md:size-8"
                  >
                    <ArrowUp aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    data-move="down"
                    disabled={index === items.length - 1}
                    onClick={() => move(index, 1)}
                    aria-label={`Move ${item.text.trim() || `item ${index + 1}`} down`}
                    className="size-11 shrink-0 text-muted-foreground hover:text-foreground md:size-8"
                  >
                    <ArrowDown aria-hidden />
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => removeAt(index, false)}
                  aria-label={item.text.trim() ? `Remove ${item.text.trim()}` : `Remove item ${index + 1}`}
                  className="size-11 shrink-0 text-muted-foreground hover:text-foreground md:size-8"
                >
                  <X aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <Button
        type="button"
        variant="outline"
        disabled={atLimit}
        onClick={() => insertAfter(items.length - 1)}
        className="h-11 w-full justify-start border-dashed text-muted-foreground hover:text-foreground md:h-8"
      >
        {items.length ? <Plus aria-hidden /> : <ListChecks aria-hidden />}
        {items.length ? "Add item" : "Add a checklist"}
      </Button>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {error ? (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      ) : (
        atLimit && <p className="text-xs text-muted-foreground">Checklists can have up to {NOTE_LIMITS.checklistItems} items.</p>
      )}
    </div>
  );
}
