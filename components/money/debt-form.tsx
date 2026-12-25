"use client";

import { useState } from "react";
import { flushSync } from "react-dom";
import type { Debt, DebtDirection } from "@/lib/types";
import { newId, nowIso } from "@/lib/format";
import { moneyToInput, parseMoney, validateLength, validateMoney } from "@/lib/validation";
import { validateDate } from "@/lib/validation/date";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { focusField } from "@/components/cards/focus-field";
import { DatePicker } from "@/components/common/date-picker";
import { FormField, inputClass } from "@/components/common/form-field";
import { FormOverlay, useUnsavedChanges } from "@/components/common/form-overlay";
import { MoneyInput } from "@/components/common/money-input";

export const DEBT_FORM_ID = "debt-form";

type Errors = { counterparty?: string | null; amount?: string | null; dueDate?: string | null };

type DebtFieldsProps = { debt?: Debt; direction: DebtDirection; onSave: (debt: Debt) => void };

function DebtFields({ debt, direction: initialDirection, onSave }: DebtFieldsProps) {
  const [direction, setDirection] = useState<DebtDirection>(debt?.direction ?? initialDirection);
  const [draft, setDraft] = useState({
    counterparty: debt?.counterparty ?? "",
    amount: moneyToInput(debt?.amount),
    dueDate: debt?.dueDate ?? "",
    note: debt?.note ?? "",
  });
  const [errors, setErrors] = useState<Errors>({});
  useUnsavedChanges({ direction, draft });
  const owe = direction === "i-owe";

  function set(patch: Partial<typeof draft>) {
    setDraft((current) => ({ ...current, ...patch }));
    setErrors((current) => ({ ...current, ...Object.fromEntries(Object.keys(patch).map((key) => [key, null])) }));
  }

  function check(): Errors {
    const amount = validateMoney(draft.amount, { required: true });
    return {
      counterparty: draft.counterparty.trim() ? validateLength(draft.counterparty, 60, { label: "a name" }) : owe ? "Enter who you owe" : "Enter who owes you",
      amount: amount ?? (parseMoney(draft.amount) === 0 ? "Enter an amount above 0" : null),
      dueDate: draft.dueDate ? validateDate(draft.dueDate) : null,
    };
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = check();
    const first = (["counterparty", "amount", "dueDate"] as const).find((key) => found[key]);
    if (first) {
      flushSync(() => setErrors(found));
      focusField(`debt-${first}`);
      return;
    }
    const now = nowIso();
    const note = draft.note.trim();
    onSave({
      ...(debt ?? {}),
      id: debt?.id ?? newId("debt"),
      direction,
      counterparty: draft.counterparty.trim(),
      amount: parseMoney(draft.amount) ?? 0,
      ...(draft.dueDate ? { dueDate: draft.dueDate } : { dueDate: undefined }),
      ...(note ? { note } : { note: undefined }),
      createdAt: debt?.createdAt ?? now,
      updatedAt: now,
    });
  }

  return (
    <form id={DEBT_FORM_ID} onSubmit={handleSubmit} noValidate className="space-y-4">
      <ToggleGroup
        type="single"
        variant="outline"
        spacing={0}
        aria-label="Direction"
        value={direction}
        onValueChange={(value) => value && setDirection(value as DebtDirection)}
        className="grid w-full grid-cols-2"
      >
        <ToggleGroupItem value="i-owe" className="h-11 w-full data-[state=on]:bg-primary data-[state=on]:text-primary-foreground md:h-9">
          I owe
        </ToggleGroupItem>
        <ToggleGroupItem value="owed-to-me" className="h-11 w-full data-[state=on]:bg-primary data-[state=on]:text-primary-foreground md:h-9">
          Owed to me
        </ToggleGroupItem>
      </ToggleGroup>
      <FormField id="debt-counterparty" label={owe ? "Owed to" : "Owed by"} required error={errors.counterparty}>
        {(control) => (
          <Input
            {...control}
            value={draft.counterparty}
            onChange={(event) => set({ counterparty: event.target.value })}
            onBlur={() => draft.counterparty.trim() && setErrors((current) => ({ ...current, counterparty: check().counterparty }))}
            placeholder="Friend, loan, rent…"
            maxLength={80}
            autoComplete="off"
            className={inputClass}
          />
        )}
      </FormField>
      <FormField id="debt-amount" label={owe ? "Amount you owe" : "Amount owed to you"} required error={errors.amount}>
        {(control) => <MoneyInput {...control} value={draft.amount} onValueChange={(amount) => set({ amount })} placeholder="5,000" />}
      </FormField>
      <FormField id="debt-dueDate" label="Due date" optional error={errors.dueDate}>
        {(control) => <DatePicker {...control} value={draft.dueDate} onValueChange={(dueDate) => set({ dueDate })} />}
      </FormField>
      <FormField id="debt-note" label="Note" optional>
        {(control) => <Input {...control} value={draft.note} onChange={(event) => set({ note: event.target.value })} maxLength={200} autoComplete="off" className={inputClass} />}
      </FormField>
      {!owe && <p className="text-xs text-muted-foreground">Money owed to you is not counted in total money until it is paid back.</p>}
    </form>
  );
}

type DebtFormProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  debt?: Debt;
  direction: DebtDirection;
  onSave: (debt: Debt) => void;
};

export function DebtForm({ open, onOpenChange, debt, direction, onSave }: DebtFormProps) {
  return (
    <FormOverlay
      open={open}
      onOpenChange={onOpenChange}
      title={debt ? "Edit money owed" : "Add money owed"}
      formId={DEBT_FORM_ID}
      submitLabel={debt ? "Save changes" : "Add"}
    >
      <DebtFields debt={debt} direction={direction} onSave={onSave} />
    </FormOverlay>
  );
}
