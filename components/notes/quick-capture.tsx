"use client";

import { useState } from "react";
import { CornerDownLeft, X } from "lucide-react";
import { looksLikeUrl, NOTE_LIMITS } from "@/lib/notes";
import { Button } from "@/components/ui/button";
import { NoteTypeChip } from "@/components/notes/note-type-chip";

type QuickCaptureProps = {
  inherited: { id: string; label: string }[];
  onCapture: (value: string, isUrl: boolean, skipped: string[]) => void;
};

export function QuickCapture({ inherited, onCapture }: QuickCaptureProps) {
  const [value, setValue] = useState("");
  const [skipped, setSkipped] = useState<string[]>([]);
  const applied = inherited.filter((item) => !skipped.includes(item.id));
  const trimmed = value.trim();
  const isUrl = looksLikeUrl(trimmed);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!trimmed) return;
    onCapture(trimmed, isUrl, skipped);
    setValue("");
    setSkipped([]);
  }

  return (
    <form
      onSubmit={submit}
      className="flex flex-wrap items-center gap-1 rounded-xl border bg-card p-1.5 shadow-card transition-colors duration-150 focus-within:border-ring/60 focus-within:ring-2 focus-within:ring-ring/20"
    >
      <NoteTypeChip type={isUrl ? "link" : "note"} className="size-9" />
      <label htmlFor="quick-capture" className="sr-only">
        Jot a note or paste a link
      </label>
      <textarea
        id="quick-capture"
        rows={1}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.currentTarget.form?.requestSubmit();
        }}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="Jot a note or paste a link…"
        maxLength={NOTE_LIMITS.content}
        enterKeyHint="done"
        autoComplete="off"
        className="field-sizing-content max-h-32 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-2 py-2.5 text-base outline-none placeholder:text-muted-foreground md:min-h-9 md:py-2 md:text-sm"
      />
      {trimmed && (
        <span className="text-xs text-muted-foreground max-sm:capitalize" aria-live="polite">
          <span className="max-sm:sr-only">Saves as </span>
          {isUrl ? "link" : "note"}
        </span>
      )}
      <Button type="submit" disabled={!trimmed} className="h-11 shrink-0 px-3 md:h-8">
        <CornerDownLeft aria-hidden />
        Save
      </Button>
      {applied.length > 0 && (
        <ul aria-label="Added to this note" className="flex w-full flex-wrap gap-1.5 px-1 pb-1">
          {applied.map((item) => (
            <li key={item.id} className="min-w-0">
              <button
                type="button"
                onClick={() => setSkipped((current) => [...current, item.id])}
                aria-label={`Don't add ${item.label}`}
                className="inline-flex h-11 max-w-full items-center gap-1 rounded-md bg-muted px-2 text-xs text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:h-6 md:pointer-coarse:h-11"
              >
                <span className="truncate">{item.label}</span>
                <X className="size-3 shrink-0" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
