"use client";

import { useState } from "react";
import type { Vehicle, VehicleDocument, VehicleDocumentKind } from "@/lib/types";
import { TEXT_LIMITS, validateDate, validateTitle } from "@/lib/validation";
import { documentExpiry, documentKinds, kindHasExpiry, kindSyncsRenewal } from "@/lib/vehicles";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DatePicker } from "@/components/common/date-picker";
import { FormField, inputClass, triggerClass } from "@/components/common/form-field";
import { useUnsavedChanges } from "@/components/common/form-overlay";

type VehicleDocumentFormProps = {
  id: string;
  vehicle: Vehicle;
  document: VehicleDocument;
  onSave: (document: VehicleDocument) => void;
};

const renewalLabels: Partial<Record<VehicleDocumentKind, string>> = {
  rc: "registration",
  insurance: "insurance",
  puc: "PUC",
};

export function VehicleDocumentForm({ id, vehicle, document, onSave }: VehicleDocumentFormProps) {
  const [kind, setKind] = useState<VehicleDocumentKind>(document.kind);
  const [title, setTitle] = useState(document.title);
  const [expiresOn, setExpiresOn] = useState(documentExpiry(vehicle, document) ?? "");
  const [errors, setErrors] = useState<{ title?: string | null; expiresOn?: string | null }>({});
  useUnsavedChanges({ kind, title, expiresOn });
  const kinds = (Object.keys(documentKinds) as VehicleDocumentKind[]).filter(
    (option) => option !== "puc" || vehicle.fuel !== "Electric" || document.kind === "puc"
  );
  const showExpiry = kindHasExpiry(kind);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = {
      title: validateTitle(title),
      expiresOn: showExpiry ? validateDate(expiresOn, { label: "expiry date" }) : null,
    };
    setErrors(next);
    if (next.title || next.expiresOn) {
      window.document.getElementById(next.title ? `${id}-title` : `${id}-expires`)?.focus();
      return;
    }
    onSave({ ...document, kind, title: title.trim(), expiresOn: showExpiry && expiresOn ? expiresOn : undefined });
  }

  return (
    <form id={id} onSubmit={handleSubmit} noValidate className="space-y-4">
      <FormField id={`${id}-kind`} label="Type">
        {(control) => (
          <Select value={kind} onValueChange={(value) => setKind(value as VehicleDocumentKind)}>
            <SelectTrigger {...control} className={triggerClass}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {kinds.map((option) => (
                <SelectItem key={option} value={option}>
                  {documentKinds[option].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FormField>
      <FormField id={`${id}-title`} label="Name" required error={errors.title}>
        {(control) => (
          <Input
            {...control}
            value={title}
            maxLength={TEXT_LIMITS.title}
            autoComplete="off"
            onChange={(event) => {
              setTitle(event.target.value);
              if (errors.title) setErrors((current) => ({ ...current, title: null }));
            }}
            className={inputClass}
          />
        )}
      </FormField>
      {showExpiry && (
        <FormField
          id={`${id}-expires`}
          label="Valid till"
          optional
          error={errors.expiresOn}
          hint={
            kindSyncsRenewal(kind)
              ? `A later date also updates the ${renewalLabels[kind]} date.`
              : "Shown as expiring 60 days before"
          }
        >
          {(control) => (
            <DatePicker
              {...control}
              value={expiresOn}
              onValueChange={(next) => {
                setExpiresOn(next);
                if (errors.expiresOn) setErrors((current) => ({ ...current, expiresOn: null }));
              }}
            />
          )}
        </FormField>
      )}
      <p className="truncate font-mono text-xs text-muted-foreground tabular-nums">{document.file.name}</p>
    </form>
  );
}
