"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { NoteItem } from "@/lib/types";
import { newId, nowIso } from "@/lib/format";
import {
  applyDraft,
  draftFromNote,
  editorSync,
  firstError,
  hasErrors,
  noteTypes,
  sameDraft,
  validateDraft,
  type NoteDraft,
  type NoteDraftErrors,
} from "@/lib/notes";
import { ConfirmDeleteDialog } from "@/components/common/confirm-delete-dialog";
import { FormOverlay } from "@/components/common/form-overlay";
import { NoteConflictBanner } from "@/components/notes/note-conflict-banner";
import { NOTE_FORM_ID, NoteForm, noteFieldId } from "@/components/notes/note-form";
import { NoteSaveStatus, type SaveState } from "@/components/notes/note-save-status";

export const AUTOSAVE_MS = 800;

type NoteEditorProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingId?: string;
  note?: NoteItem;
  seed?: Partial<NoteItem>;
  allTags: string[];
  allCategories: string[];
  onCreate: (note: NoteItem) => void;
  onUpdate: (note: NoteItem) => void;
};

type GuardReason = "new" | "invalid" | "conflict" | "deleted";

const guardCopy: Record<GuardReason, { title: string; description: string; confirm: string }> = {
  new: { title: "Discard this note?", description: "What you've written hasn't been saved yet.", confirm: "Discard" },
  invalid: {
    title: "Discard unsaved changes?",
    description: "Your latest changes have a problem, so they weren't saved. Everything before them is saved.",
    confirm: "Discard changes",
  },
  conflict: {
    title: "Discard your changes?",
    description: "This note was changed on another device while you were editing. Discarding keeps the other version.",
    confirm: "Discard mine",
  },
  deleted: {
    title: "Discard your changes?",
    description: "This note was deleted on another device. Discarding loses what you wrote here.",
    confirm: "Discard",
  },
};

function focusField(errors: NoteDraftErrors) {
  const field = firstError(errors);
  if (!field) return;
  window.setTimeout(() => {
    const element = document.getElementById(noteFieldId(field));
    const target = element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement ? element : element?.querySelector<HTMLElement>("input, textarea");
    target?.focus();
  }, 0);
}

export function NoteEditor({ open, onOpenChange, editingId, note, seed, allTags, allCategories, onCreate, onUpdate }: NoteEditorProps) {
  const editing = Boolean(editingId);
  const [initial] = useState(() => draftFromNote(editing ? note : seed));
  const [draft, setDraft] = useState<NoteDraft>(initial);
  const [base, setBase] = useState<NoteItem | undefined>(editing ? note : undefined);
  const [attempt, setAttempt] = useState(0);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [guard, setGuard] = useState<GuardReason | null>(null);
  const flushRef = useRef<(() => void) | null>(null);

  const errors = useMemo(() => validateDraft(draft), [draft]);
  const valid = !hasErrors(errors);
  const sync = editing ? editorSync(base, note, draft) : "in-sync";

  if (sync === "adopt" && note) {
    if (!sameDraft(draft, draftFromNote(note))) setDraft(draftFromNote(note));
    setBase(note);
  }

  const dirty = editing ? Boolean(base) && !sameDraft(draft, draftFromNote(base)) : !sameDraft(draft, initial);
  const canAutosave = editing && open && sync === "in-sync" && dirty && valid && Boolean(note);
  const shownErrors = editing || attempt > 0 ? errors : {};
  const label = noteTypes[draft.type].label;

  function commit(next: NoteDraft = draft) {
    if (!note) return;
    const item = applyDraft(note, next, { id: note.id, now: nowIso() });
    onUpdate(item);
    setBase(item);
    setSavedAt(item.updatedAt);
  }

  useEffect(() => {
    flushRef.current = canAutosave ? () => commit() : null;
  });

  useEffect(() => () => flushRef.current?.(), []);

  useEffect(() => {
    if (!canAutosave) return;
    const timer = window.setTimeout(() => flushRef.current?.(), AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [canAutosave, draft]);

  const unsaved = open && dirty && (!editing || !valid || sync === "conflict" || sync === "deleted" || canAutosave);
  useEffect(() => {
    if (!unsaved) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [unsaved]);

  function finish(saved: boolean) {
    onOpenChange(false);
    if (saved) toast.success(`${label} saved`);
  }

  function closeReason(): GuardReason | null {
    if (!dirty) return null;
    if (!editing) return "new";
    if (sync === "conflict" || sync === "deleted") return sync;
    return valid ? null : "invalid";
  }

  function handleOpenChange(next: boolean) {
    if (next) {
      onOpenChange(true);
      return;
    }
    const reason = closeReason();
    if (reason) {
      setGuard(reason);
      return;
    }
    if (canAutosave) commit();
    finish(editing && (canAutosave || savedAt !== null));
  }

  function handleSubmit(patch?: Partial<NoteDraft>) {
    const next = patch ? { ...draft, ...patch } : draft;
    if (patch) setDraft(next);
    const nextErrors = validateDraft(next);
    if (hasErrors(nextErrors)) {
      setAttempt((count) => count + 1);
      focusField(nextErrors);
      return;
    }
    if (!editing) {
      onCreate(applyDraft(seed, next, { id: newId("nt"), now: nowIso() }));
      onOpenChange(false);
      return;
    }
    if (sync === "conflict" || sync === "deleted") {
      document.getElementById("note-conflict")?.focus();
      return;
    }
    const changed = Boolean(base) && !sameDraft(next, draftFromNote(base));
    if (changed) commit(next);
    finish(changed || savedAt !== null);
  }

  function keepMine() {
    if (!note) return;
    setBase(note);
    if (valid) commit();
  }

  function takeTheirs() {
    if (!note) return;
    setDraft(draftFromNote(note));
    setBase(note);
  }

  function saveAsNew() {
    if (!valid) {
      setAttempt((count) => count + 1);
      focusField(errors);
      return;
    }
    onCreate(applyDraft({ links: base?.links }, draft, { id: newId("nt"), now: nowIso() }));
    onOpenChange(false);
    toast.success(`Saved as a new ${label.toLowerCase()}`);
  }

  const saveState: SaveState = !dirty ? (savedAt ? "saved" : "idle") : valid ? "saving" : "invalid";

  const status = editing ? (
    sync === "conflict" || sync === "deleted" ? (
      <NoteConflictBanner
        id="note-conflict"
        kind={sync}
        onKeepMine={keepMine}
        onUseTheirs={takeTheirs}
        onSaveAsNew={saveAsNew}
      />
    ) : (
      <NoteSaveStatus state={saveState} />
    )
  ) : null;

  const copy = guard ? guardCopy[guard] : guardCopy.new;

  return (
    <>
      <FormOverlay
        open={open}
        onOpenChange={handleOpenChange}
        title={editing ? `Edit ${label.toLowerCase()}` : `New ${label.toLowerCase()}`}
        description={editing ? "Changes save automatically as you type." : "A title or a few words is enough. Tidy it up later."}
        formId={NOTE_FORM_ID}
        submitLabel={editing ? "Done" : `Add ${label.toLowerCase()}`}
        cancelLabel={editing ? "Close" : "Cancel"}
      >
        <NoteForm
          draft={draft}
          errors={shownErrors}
          allTags={allTags}
          allCategories={allCategories}
          attempt={attempt}
          onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))}
          onSubmit={handleSubmit}
          status={status}
        />
      </FormOverlay>
      <ConfirmDeleteDialog
        open={guard !== null}
        onOpenChange={(next) => !next && setGuard(null)}
        title={copy.title}
        description={copy.description}
        confirmLabel={copy.confirm}
        tone="default"
        onConfirm={() => {
          setGuard(null);
          setDraft(base ? draftFromNote(base) : initial);
          onOpenChange(false);
        }}
      />
    </>
  );
}
