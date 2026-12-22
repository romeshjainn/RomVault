"use client";

import { useId, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/common/date-picker";
import { fieldControlProps } from "@/components/common/form-field";

type ProfileFieldRowProps = {
  label: string;
  value: string;
  icon: React.ReactNode;
  onSave: (value: string) => void;
  mono?: boolean;
  type?: React.HTMLInputTypeAttribute;
  autoComplete?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  optional?: boolean;
  hint?: string;
  maxLength?: number;
  min?: string;
  max?: string;
  validate?: (value: string) => string | null;
  display?: (value: string) => string;
};

export function ProfileFieldRow({
  label,
  value,
  icon,
  onSave,
  mono = false,
  type = "text",
  autoComplete,
  inputMode,
  optional = false,
  hint,
  maxLength,
  min,
  max,
  validate,
  display,
}: ProfileFieldRowProps) {
  const inputId = useId();
  const editRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function startEditing() {
    setDraft(value);
    setError(null);
    setEditing(true);
  }

  function finishEditing() {
    setEditing(false);
    requestAnimationFrame(() => editRef.current?.focus());
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = draft.trim();
    const problem = next ? (validate?.(next) ?? null) : optional ? null : `Enter your ${label.toLowerCase()}`;
    if (problem) {
      setError(problem);
      inputRef.current?.focus();
      return;
    }
    if (next !== value) onSave(next);
    finishEditing();
  }

  if (editing) {
    return (
      <form noValidate onSubmit={handleSubmit} className="space-y-3 bg-subtle px-4 py-4 md:px-5">
        <label htmlFor={inputId} className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <span className="[&_svg]:size-4" aria-hidden>
            {icon}
          </span>
          {label}
          {optional && <span className="font-normal text-muted-foreground"> · optional</span>}
        </label>
        {type === "date" ? (
          <DatePicker
            {...fieldControlProps(inputId, { error, hint, required: !optional })}
            ref={inputRef}
            value={draft}
            autoFocus
            autoComplete={autoComplete}
            min={min}
            max={max}
            onValueChange={(next) => {
              setDraft(next);
              setError(null);
            }}
            onKeyDown={(event) => event.key === "Escape" && finishEditing()}
            className="bg-card dark:bg-card"
          />
        ) : (
          <Input
            {...fieldControlProps(inputId, { error, hint, required: !optional })}
            ref={inputRef}
            type={type}
            value={draft}
            autoFocus
            autoComplete={autoComplete}
            inputMode={inputMode}
            maxLength={maxLength}
            min={min}
            max={max}
            onChange={(event) => {
              setDraft(event.target.value);
              setError(null);
            }}
            onKeyDown={(event) => event.key === "Escape" && finishEditing()}
            className={cn("h-11 bg-card text-base md:h-9 md:text-sm dark:bg-card", mono && "font-mono tabular-nums")}
          />
        )}
        {error ? (
          <p id={`${inputId}-error`} className="text-xs text-destructive">
            {error}
          </p>
        ) : (
          hint && (
            <p id={`${inputId}-hint`} className="text-xs text-muted-foreground">
              {hint}
            </p>
          )
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" className="h-11 px-3.5 md:h-8" onClick={finishEditing}>
            Cancel
          </Button>
          <Button type="submit" className="h-11 px-3.5 md:h-8">
            Save changes
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex min-h-16 items-center gap-3.5 px-4 py-3 md:px-5">
      <span className="shrink-0 text-muted-foreground [&_svg]:size-4" aria-hidden>
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={cn("mt-0.5 truncate text-sm font-medium", mono && value && "font-mono tabular-nums", !value && "font-normal text-muted-foreground")}>
          {value ? (display ? display(value) : value) : "Not set"}
        </p>
      </div>
      <Button
        ref={editRef}
        variant="ghost"
        size="icon"
        aria-label={`${value ? "Edit" : "Add"} ${label.toLowerCase()}`}
        onClick={startEditing}
        className="-mr-2 size-11 shrink-0 text-muted-foreground hover:text-foreground md:size-8"
      >
        <Pencil aria-hidden />
      </Button>
    </div>
  );
}
