"use client";

import { useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { NoteType } from "@/lib/types";
import { domainOf, NOTE_LIMITS, normalizeTag, normalizeUrl, noteTypeIds, noteTypes, sameCategory, type NoteDraft, type NoteDraftErrors } from "@/lib/notes";
import { canAddTag, charCount, urlField } from "@/lib/validation";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { DetailAccordion, DetailAccordionSection } from "@/components/common/detail-accordion";
import { FormField, inputClass } from "@/components/common/form-field";
import { ChecklistEditor } from "@/components/notes/checklist-editor";
import { LinkPreview } from "@/components/notes/link-preview";
import { SuggestionChip } from "@/components/notes/suggestion-chip";

export const NOTE_FORM_ID = "note-form";

export const noteFieldId = (field: keyof NoteDraftErrors) => `note-field-${field}`;

function lengthHint(value: string, limit: number) {
  const length = charCount(value);
  return length > limit * 0.9 ? `${length.toLocaleString("en-IN")} / ${limit.toLocaleString("en-IN")} characters` : undefined;
}

type NoteFormProps = {
  draft: NoteDraft;
  errors: NoteDraftErrors;
  allTags: string[];
  allCategories: string[];
  onChange: (patch: Partial<NoteDraft>) => void;
  onSubmit: (patch?: Partial<NoteDraft>) => void;
  attempt: number;
  status?: React.ReactNode;
};

export function NoteForm({ draft, errors, allTags, allCategories, onChange, onSubmit, attempt, status }: NoteFormProps) {
  const [typedAt, setTypedAt] = useState<number | null>(null);
  const [tagInput, setTagInput] = useState("");
  const [tagError, setTagError] = useState<string | null>(null);
  const ids = {
    url: noteFieldId("url"),
    title: noteFieldId("title"),
    content: noteFieldId("content"),
    checklist: noteFieldId("checklist"),
    category: noteFieldId("category"),
    tags: noteFieldId("tags"),
    siteName: noteFieldId("siteName"),
    pin: "note-field-pin",
    favorite: "note-field-favorite",
  };
  const isLink = draft.type === "link";
  const pendingTag = normalizeTag(tagInput);
  const tagSuggestions = allTags.filter((tag) => !draft.tags.includes(tag) && tag.includes(pendingTag)).slice(0, 6);
  const categorySuggestions = allCategories
    .filter((category) => !sameCategory(category, draft.category) && category.toLowerCase().includes(draft.category.trim().toLowerCase()))
    .slice(0, 6);
  const previewUrl = isLink ? normalizeUrl(draft.url) : undefined;

  function addTag(raw: string) {
    if (!normalizeTag(raw)) {
      setTagInput("");
      return;
    }
    const error = canAddTag(draft.tags, raw);
    setTagError(error);
    if (error) return;
    onChange({ tags: [...draft.tags, normalizeTag(raw)] });
    setTagInput("");
  }

  function setType(type: NoteType) {
    if (type !== draft.type) onChange({ type });
  }

  const moreMeta = [
    draft.category.trim(),
    draft.tags.length > 0 && `${draft.tags.length} ${draft.tags.length === 1 ? "tag" : "tags"}`,
    draft.pinned && "Pinned",
    draft.favorite && "Favorite",
  ]
    .filter(Boolean)
    .join(" · ");
  const moreHasError = Boolean(errors.category || errors.tags || errors.siteName);

  return (
    <form
      id={NOTE_FORM_ID}
      onSubmit={(event) => {
        event.preventDefault();
        const patch = pendingTag && !canAddTag(draft.tags, tagInput) ? { tags: [...draft.tags, pendingTag] } : undefined;
        if (patch) setTagInput("");
        onSubmit(patch);
      }}
      className="space-y-5"
      noValidate
    >
      {status}

      <div role="radiogroup" aria-label="Type" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
        {noteTypeIds.map((id) => {
          const Icon = noteTypes[id].icon;
          const active = draft.type === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setType(id)}
              className={cn(
                "flex h-11 items-center justify-center gap-1.5 rounded-md text-sm outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring md:h-8",
                active ? "bg-card font-medium text-foreground shadow-card" : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Icon className="size-4" aria-hidden />
              {noteTypes[id].label}
            </button>
          );
        })}
      </div>

      {isLink && (
        <div className="space-y-2">
          <FormField id={ids.url} label="Link" required hint="Paste a web address" error={typedAt === attempt ? undefined : errors.url}>
            {(control) => (
              <Input
                {...control}
                {...urlField.input}
                value={draft.url}
                onChange={(event) => {
                  setTypedAt(attempt);
                  onChange({ url: event.target.value });
                }}
                onBlur={() => setTypedAt(null)}
                className={cn(inputClass, "font-mono")}
              />
            )}
          </FormField>
          {previewUrl && !errors.url && (
            <LinkPreview note={{ url: previewUrl, siteName: draft.siteName.trim() || undefined }} />
          )}
        </div>
      )}

      <FormField
        id={ids.title}
        label="Title"
        optional
        hint={lengthHint(draft.title, NOTE_LIMITS.title) ?? (isLink ? "Uses the site name if left empty" : "Uses the first line if left empty")}
        error={errors.title}
      >
        {(control) => (
          <Input
            {...control}
            value={draft.title}
            maxLength={NOTE_LIMITS.title}
            onChange={(event) => onChange({ title: event.target.value })}
            placeholder="Give it a short name"
            autoComplete="off"
            enterKeyHint="next"
            className={inputClass}
          />
        )}
      </FormField>

      <FormField
        id={ids.content}
        label={isLink ? "Why you saved it" : "Note"}
        optional
        hint={lengthHint(draft.content, NOTE_LIMITS.content) ?? "Links open with a tap. Use **bold**, and start lines with - or 1. for lists."}
        error={errors.content}
      >
        {(control) => (
          <Textarea
            {...control}
            value={draft.content}
            onChange={(event) => onChange({ content: event.target.value })}
            placeholder={isLink ? "Read later, compare prices, share with family…" : "Write anything you want to remember…"}
            rows={isLink ? 2 : 5}
            className="field-sizing-content max-h-[50dvh] min-h-20 resize-none text-base md:text-sm"
          />
        )}
      </FormField>

      {!isLink && <ChecklistEditor id={ids.checklist} items={draft.checklist} onChange={(checklist) => onChange({ checklist })} error={errors.checklist} />}

      <DetailAccordion key={attempt} defaultValue={moreMeta || moreHasError ? ["more"] : []}>
        <DetailAccordionSection value="more" title="More details" icon={SlidersHorizontal} meta={moreMeta}>
          <div className="space-y-4">
            <div className="space-y-2">
              <FormField id={ids.category} label="Category" optional hint={lengthHint(draft.category, NOTE_LIMITS.category) ?? "Group related notes, like Home or Travel"} error={errors.category}>
                {(control) => (
                  <Input
                    {...control}
                    value={draft.category}
                    maxLength={NOTE_LIMITS.category}
                    onChange={(event) => onChange({ category: event.target.value })}
                    placeholder="e.g. Home"
                    autoComplete="off"
                    className={inputClass}
                  />
                )}
              </FormField>
              {categorySuggestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Existing categories">
                  {categorySuggestions.map((category) => (
                    <SuggestionChip key={category} label={category} onClick={() => onChange({ category })} />
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <FormField
                id={ids.tags}
                label="Tags"
                optional
                hint="Press Enter or comma to add. Spaces become dashes."
                error={tagError ?? errors.tags}
              >
                {(control) => (
                  <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-md border bg-transparent px-2 py-1.5 shadow-xs focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 md:min-h-9 dark:bg-input/30">
                    {draft.tags.map((tag) => (
                      <span key={tag} className="inline-flex h-8 items-center gap-0.5 rounded-md bg-muted pr-0.5 pl-2 text-xs md:h-6">
                        #{tag}
                        <button
                          type="button"
                          onClick={() => {
                            onChange({ tags: draft.tags.filter((t) => t !== tag) });
                            setTagError(null);
                          }}
                          aria-label={`Remove tag ${tag}`}
                          className="relative flex size-7 items-center justify-center rounded text-muted-foreground outline-none after:absolute after:-inset-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:size-5 md:after:-inset-1"
                        >
                          <X className="size-3" aria-hidden />
                        </button>
                      </span>
                    ))}
                    <input
                      {...control}
                      value={tagInput}
                      onChange={(event) => {
                        const value = event.target.value;
                        if (value.endsWith(",")) addTag(value.slice(0, -1));
                        else {
                          setTagInput(value);
                          if (tagError) setTagError(null);
                        }
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                          event.preventDefault();
                          addTag(tagInput);
                        } else if (event.key === "Backspace" && !tagInput && draft.tags.length) {
                          onChange({ tags: draft.tags.slice(0, -1) });
                        }
                      }}
                      onBlur={() => pendingTag && addTag(tagInput)}
                      placeholder={draft.tags.length ? "" : "e.g. tax, home-loan"}
                      autoComplete="off"
                      autoCapitalize="none"
                      enterKeyHint="done"
                      className="h-8 min-w-24 flex-1 bg-transparent px-1 text-base outline-none placeholder:text-muted-foreground md:h-6 md:text-sm"
                    />
                  </div>
                )}
              </FormField>
              {tagSuggestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Suggested tags">
                  {tagSuggestions.map((tag) => (
                    <SuggestionChip key={tag} label={tag} onClick={() => addTag(tag)} />
                  ))}
                </div>
              )}
            </div>

            {isLink && (
              <FormField id={ids.siteName} label="Site name" optional hint={lengthHint(draft.siteName, NOTE_LIMITS.siteName) ?? "Shown instead of the address"} error={errors.siteName}>
                {(control) => (
                  <Input
                    {...control}
                    value={draft.siteName}
                    maxLength={NOTE_LIMITS.siteName}
                    onChange={(event) => onChange({ siteName: event.target.value })}
                    placeholder={previewUrl ? domainOf(previewUrl) : "e.g. Income Tax portal"}
                    autoComplete="off"
                    className={inputClass}
                  />
                )}
              </FormField>
            )}

            <div className="space-y-2">
              <label
                htmlFor={ids.pin}
                className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-md border px-3 py-2 md:min-h-9"
              >
                <span className="text-sm">Pin to top</span>
                <Switch id={ids.pin} checked={draft.pinned} onCheckedChange={(pinned) => onChange({ pinned })} />
              </label>
              <label
                htmlFor={ids.favorite}
                className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-md border px-3 py-2 md:min-h-9"
              >
                <span className="text-sm">Add to favorites</span>
                <Switch id={ids.favorite} checked={draft.favorite} onCheckedChange={(favorite) => onChange({ favorite })} />
              </label>
            </div>
          </div>
        </DetailAccordionSection>
      </DetailAccordion>
    </form>
  );
}
