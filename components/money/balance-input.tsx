"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { sameAmount } from "@/lib/balances";
import { localDateIso, todayIso } from "@/lib/format";
import {
  formatMoney,
  moneyToInput,
  parseMoney,
  validateMoney,
} from "@/lib/validation";
import { MoneyInput } from "@/components/common/money-input";
import { Button } from "@/components/ui/button";
import type { BalanceEdit } from "@/lib/transactions/balance";

type BalanceInputProps = {
  id: string;
  label: string;
  value: number | undefined;
  max?: number;
  show: boolean;
  onCommit: (amount: number, edit: BalanceEdit) => void;
  onEnter?: (input: HTMLInputElement) => void;
  onClose?: () => void;
  autoFocus?: boolean;
  spend?: "subtract" | "add";
  saveLabel?: string;
  updatedOn?: string;
  className?: string;
} & Pick<React.ComponentProps<"input">, "enterKeyHint" | "aria-describedby">;

type Mode = "set" | "spent" | "paid";

const MODES: Record<"subtract" | "add", { mode: Mode; label: string }[]> = {
  subtract: [
    { mode: "set", label: "Set balance" },
    { mode: "spent", label: "Spent" },
  ],
  add: [
    { mode: "set", label: "Set owed" },
    { mode: "spent", label: "Spent" },
    { mode: "paid", label: "Paid off" },
  ],
};

const inputOf = (value: number | undefined) => (value !== undefined && value < 0 ? "" : moneyToInput(value));

function resolveAmount(
  draft: string,
  value: number | undefined,
  max: number | undefined,
  mode: Mode,
  spend: "subtract" | "add" | undefined,
): { error: string | null; amount?: number; edit?: BalanceEdit } {
  const error = validateMoney(draft, {
    max: mode === "set" ? max : undefined,
  });
  if (error) return { error };
  const typed = parseMoney(draft);
  if (typed === undefined) return { error: null };
  if (mode === "set" || !spend)
    return {
      error: null,
      amount: sameAmount(typed, value) ? undefined : typed,
      edit: { source: "manual", mode: "set" },
    };
  if (typed === 0) return { error: null };
  const delta = mode === "paid" || spend === "subtract" ? -typed : typed;
  const next = Math.round(((value ?? 0) + delta) * 100) / 100;
  if (next < 0 && spend !== "add") return { error: "That's more than the balance" };
  if (max !== undefined && Math.abs(next) > max)
    return { error: `Amount can't be more than ${formatMoney(max)}` };
  return { error: null, amount: next, edit: { source: "manual", mode, delta } };
}

export function BalanceInput({
  id,
  label,
  value,
  max,
  show,
  onCommit,
  onEnter,
  onClose,
  autoFocus = false,
  spend,
  saveLabel,
  updatedOn,
  enterKeyHint = "done",
  className,
  "aria-describedby": describedBy,
}: BalanceInputProps) {
  const input = useRef<HTMLInputElement>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const pending = useRef<string | null>(null);
  const cancelled = useRef(false);
  const [mode, setMode] = useState<Mode>("set");
  const latest = useRef({ value, max, onCommit, mode, spend });
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    latest.current = { value, max, onCommit, mode, spend };
  });

  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);

  useEffect(() => {
    function flush() {
      if (pending.current === null) return;
      const { value, max, mode, spend } = latest.current;
      const { amount, edit } = resolveAmount(
        pending.current,
        value,
        max,
        mode,
        spend,
      );
      if (amount === undefined || !edit) return;
      pending.current = null;
      setDraft(null);
      setMode("set");
      latest.current.onCommit(amount, edit);
    }
    function flushWhenHidden() {
      if (document.visibilityState === "hidden") flush();
    }
    document.addEventListener("visibilitychange", flushWhenHidden);
    return () => {
      document.removeEventListener("visibilitychange", flushWhenHidden);
      flush();
    };
  }, []);

  function change(next: string | null) {
    pending.current = next;
    setDraft(next);
    setError(null);
  }

  function handleFocus() {
    if (pending.current === null)
      change(mode === "set" ? inputOf(value) : "");
    requestAnimationFrame(() => {
      if (document.activeElement === input.current) input.current?.select();
    });
  }

  function handleBlur(event: React.FocusEvent) {
    if (
      event.relatedTarget instanceof Node &&
      wrapper.current?.contains(event.relatedTarget)
    )
      return;
    finish();
  }

  function finish() {
    const typed = cancelled.current ? null : pending.current;
    cancelled.current = false;
    const result =
      typed === null
        ? { error: null, amount: undefined }
        : resolveAmount(typed, value, max, mode, spend);
    if (result.error) {
      setError(result.error);
      return;
    }
    change(null);
    setMode("set");
    if (result.amount !== undefined && result.edit) onCommit(result.amount, result.edit);
    onClose?.();
  }

  function selectMode(next: Mode) {
    setMode(next);
    change(next === "set" ? inputOf(value) : "");
    input.current?.focus();
  }

  function moveMode(event: React.KeyboardEvent<HTMLDivElement>) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step || !spend) return;
    event.preventDefault();
    const options = MODES[spend];
    const index = (options.findIndex((option) => option.mode === mode) + step + options.length) % options.length;
    const next = options[index].mode;
    setMode(next);
    change(next === "set" ? inputOf(value) : "");
    event.currentTarget.querySelectorAll("button")[index]?.focus();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      if (onEnter) onEnter(event.currentTarget);
      else event.currentTarget.blur();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelled.current = true;
      event.currentTarget.blur();
    }
  }

  return (
    <div ref={wrapper} className={cn("group min-w-0", className)}>
      {spend && (
        <div
          role="group"
          aria-label={`${label}: how to update`}
          className={cn("mb-1 rounded-lg border bg-muted p-0.5", mode === "set" ? "hidden group-focus-within:flex" : "flex")}
          onKeyDown={moveMode}
        >
          {MODES[spend].map((option) => (
            <button
              key={option.mode}
              type="button"
              aria-pressed={mode === option.mode}
              tabIndex={mode === option.mode ? 0 : -1}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => selectMode(option.mode)}
              onBlur={handleBlur}
              className={cn(
                "relative h-9 min-w-0 flex-1 truncate rounded-md px-1.5 text-xs font-medium text-muted-foreground outline-none transition-colors duration-150 after:absolute after:-inset-y-1 after:inset-x-0 md:h-7 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                mode === option.mode && "bg-card text-foreground shadow-xs",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
      <div className="flex items-center gap-1">
        <div className="min-w-0 flex-1">
          <MoneyInput
            ref={input}
            id={id}
            data-balance-input=""
            aria-label={label}
            aria-invalid={error ? true : undefined}
            aria-describedby={
              [error && `${id}-error`, describedBy].filter(Boolean).join(" ") ||
              undefined
            }
            enterKeyHint={enterKeyHint}
            placeholder={
              mode === "spent"
                ? "Amount spent"
                : mode === "paid"
                  ? "Amount paid"
                  : !show && value !== undefined
                    ? "••••••"
                    : value !== undefined && value < 0
                      ? `${formatMoney(-value)} credit balance`
                      : "0"
            }
            value={draft ?? (mode === "set" && show ? inputOf(value) : "")}
            onValueChange={change}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            className="text-right"
          />
        </div>
        {saveLabel && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={saveLabel}
            onMouseDown={(event) => event.preventDefault()}
            onClick={finish}
            onBlur={handleBlur}
            className="size-11 shrink-0 text-primary md:size-9"
          >
            <Check aria-hidden />
          </Button>
        )}
      </div>
      {mode !== "set" && updatedOn && localDateIso(new Date(updatedOn)) === todayIso() && (
        <p className="mt-1 text-right text-xs text-muted-foreground">
          This balance was updated today. Use {spend === "add" ? "Set owed" : "Set balance"} if this is already in it.
        </p>
      )}
      {error && (
        <p
          id={`${id}-error`}
          role="alert"
          className="mt-1 text-right text-xs text-destructive"
        >
          {error}
        </p>
      )}
    </div>
  );
}
