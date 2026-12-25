"use client";

import { useState } from "react";
import { Gauge, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { formatDate, todayIso } from "@/lib/format";
import { validateCibilScore, validateDate } from "@/lib/validation";
import { useVault } from "@/lib/vault-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toastWithUndo } from "@/components/common/undo-toast";
import { DatePicker } from "@/components/common/date-picker";
import { FormField, inputClass } from "@/components/common/form-field";
import { FormOverlay, useUnsavedChanges } from "@/components/common/form-overlay";

const FORM_ID = "cibil-score-form";

type CibilFormProps = { score?: number; checkedOn?: string; onSave: (score: number | undefined, checkedOn: string | undefined) => void };

function CibilForm({ score, checkedOn, onSave }: CibilFormProps) {
  const [value, setValue] = useState(score === undefined ? "" : String(score));
  const [date, setDate] = useState(checkedOn ?? todayIso());
  const [errors, setErrors] = useState<{ score?: string; date?: string }>({});
  useUnsavedChanges({ value, date });

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = {
      score: validateCibilScore(value) ?? undefined,
      date: validateDate(date, { label: "date", notInFuture: true }) ?? undefined,
    };
    setErrors(found);
    if (found.score || found.date) return;
    onSave(value.trim() ? Number(value) : undefined, value.trim() ? date : undefined);
  }

  return (
    <form id={FORM_ID} onSubmit={handleSubmit} noValidate className="space-y-4">
      <FormField id="cibil-score" label="CIBIL score" optional error={errors.score} hint="Between 300 and 900. Clear it to remove the score">
        {(control) => (
          <Input
            {...control}
            value={value}
            onChange={(event) => {
              setValue(event.target.value.replace(/\D/g, "").slice(0, 3));
              setErrors((current) => ({ ...current, score: undefined }));
            }}
            onBlur={() => value && setErrors((current) => ({ ...current, score: validateCibilScore(value) ?? undefined }))}
            inputMode="numeric"
            autoComplete="off"
            placeholder="790"
            className={`${inputClass} font-mono tabular-nums`}
          />
        )}
      </FormField>
      <FormField id="cibil-date" label="Last checked" error={errors.date}>
        {(control) => (
          <DatePicker
            {...control}
            value={date}
            onValueChange={(next) => {
              setDate(next);
              setErrors((current) => ({ ...current, date: undefined }));
            }}
            max={todayIso()}
            title="Last checked"
          />
        )}
      </FormField>
    </form>
  );
}

export function CibilScoreCard() {
  const { profile, actions } = useVault();
  const [open, setOpen] = useState(false);
  const { cibilScore, cibilUpdatedOn } = profile;

  function remove() {
    actions.updateProfile({ cibilScore: undefined, cibilUpdatedOn: undefined });
    toastWithUndo("CIBIL score removed", () => actions.updateProfile({ cibilScore, cibilUpdatedOn }));
  }

  return (
    <section aria-labelledby="cibil-heading" className="rounded-xl border bg-card shadow-card">
      <div className="flex min-h-14 items-center gap-3 py-1.5 pr-2 pl-4 md:pl-5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-current/10 text-primary">
          <Gauge className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="cibil-heading" className="truncate text-sm font-semibold tracking-tight">
            CIBIL score
          </h2>
          <p className="truncate text-xs text-muted-foreground">
            {cibilScore === undefined ? "Not added yet" : cibilUpdatedOn ? `Last checked ${formatDate(cibilUpdatedOn)}` : "Last checked date not added"}
          </p>
        </div>
        {cibilScore !== undefined && <span className="font-mono text-lg font-semibold tabular-nums">{cibilScore}</span>}
        <Button
          variant="ghost"
          size="icon"
          className="size-11 text-muted-foreground md:size-9"
          aria-label={cibilScore === undefined ? "Add CIBIL score" : "Update CIBIL score"}
          onClick={() => setOpen(true)}
        >
          {cibilScore === undefined ? <Plus aria-hidden /> : <Pencil aria-hidden />}
        </Button>
        {cibilScore !== undefined && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="-ml-2 size-11 text-muted-foreground md:size-9" aria-label="CIBIL score actions">
                <MoreHorizontal aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem className="min-h-11 md:min-h-8" variant="destructive" onSelect={remove}>
                <Trash2 aria-hidden />
                Remove
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <FormOverlay
        open={open}
        onOpenChange={setOpen}
        title={cibilScore === undefined ? "Add CIBIL score" : "Update CIBIL score"}
        description="For your own tracking. Check your score on the CIBIL site or your bank app."
        formId={FORM_ID}
        submitLabel="Save"
      >
        <CibilForm
          key={String(open)}
          score={cibilScore}
          checkedOn={cibilUpdatedOn}
          onSave={(score, checkedOn) => {
            actions.updateProfile({ cibilScore: score, cibilUpdatedOn: checkedOn });
            setOpen(false);
          }}
        />
      </FormOverlay>
    </section>
  );
}
