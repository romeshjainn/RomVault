"use client";

import { useState } from "react";
import { AlertTriangle, NotebookPen } from "lucide-react";
import type { Contact, ContactKind } from "@/lib/types";
import { newId, todayIso } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { FormField, inputClass } from "@/components/common/form-field";
import { FormOverlay, useChangedSinceMount } from "@/components/common/form-overlay";
import { Accordion } from "@/components/ui/accordion";
import { DetailAccordionSection } from "@/components/common/detail-accordion";
import { SegmentedControl } from "@/components/common/segmented-control";
import {
  CONTACT_LABEL_MAX,
  CONTACT_NOTE_MAX,
  contactKinds,
  formatContactValue,
  normalizeContact,
  validateContact,
  suggestedContactLabel,
  validateContactLabel,
  validateContactNote,
} from "@/components/contacts/contact-kinds";

type ContactFormProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contact?: Contact;
  contacts: Contact[];
  defaultKind?: ContactKind;
  onSubmit: (contact: Contact) => void;
};

const FORM_ID = "contact-form";

export function ContactForm({ open, onOpenChange, contact, contacts, defaultKind = "email", onSubmit }: ContactFormProps) {
  const [kind, setKind] = useState<ContactKind>(contact?.kind ?? defaultKind);
  const [value, setValue] = useState(contact?.value ?? "");
  const [label, setLabel] = useState(contact?.label ?? "");
  const [primaryChoice, setPrimaryChoice] = useState<boolean | undefined>(contact ? Boolean(contact.primary) : undefined);
  const [note, setNote] = useState(contact?.note ?? "");
  const [submitted, setSubmitted] = useState(false);
  const [valueLeft, setValueLeft] = useState(false);
  const [sections, setSections] = useState<string[]>(contact?.note ? ["more"] : []);
  const dirty = useChangedSinceMount({ kind, value, label, primaryChoice, note });

  const meta = contactKinds[kind];
  const firstOfKind = !contacts.some((c) => c.kind === kind && c.id !== contact?.id);
  const primary = primaryChoice ?? firstOfKind;
  const errors = {
    value: submitted || valueLeft ? validateContact(kind, value) : undefined,
    label: submitted ? validateContactLabel(label) : undefined,
    note: submitted ? validateContactNote(note) : undefined,
  };
  const normalized = value.trim() ? normalizeContact(kind, value) : "";
  const duplicate = normalized
    ? contacts.find((c) => c.id !== contact?.id && c.kind === kind && normalizeContact(c.kind, c.value) === normalized)
    : undefined;
  const currentPrimary = contacts.find((c) => c.kind === kind && c.primary && c.id !== contact?.id);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    const invalid = [
      ["contact-value", validateContact(kind, value)],
      ["contact-label", validateContactLabel(label)],
      ["contact-note", validateContactNote(note)],
    ].find(([, error]) => error);
    if (invalid) {
      if (invalid[0] === "contact-note") setSections((open) => (open.includes("more") ? open : [...open, "more"]));
      window.requestAnimationFrame(() => document.getElementById(invalid[0] as string)?.focus());
      return;
    }
    onSubmit({
      ...contact,
      id: contact?.id ?? newId("ct"),
      kind,
      value: formatContactValue(kind, value),
      label: label.trim() || suggestedContactLabel(kind, value),
      primary: primary || undefined,
      note: note.trim() || undefined,
      addedOn: contact?.addedOn ?? todayIso(),
    });
  }

  const alreadyPrimary = Boolean(contact?.primary);
  const primaryHint = alreadyPrimary
    ? `Your profile uses this ${meta.short}. Make another one primary to change it.`
    : primary
    ? `Your profile uses the primary ${meta.short}.`
    : currentPrimary
      ? `${currentPrimary.label} is your primary ${meta.short} now.`
      : `Your profile uses the primary ${meta.short}.`;

  return (
    <FormOverlay
      open={open}
      onOpenChange={onOpenChange}
      title={contact ? `Edit ${meta.short}` : "Add email or mobile number"}
      description={contact ? contact.label : "Save it once and reuse it across your vault."}
      formId={FORM_ID}
      submitLabel={contact ? "Save changes" : `Add ${meta.short}`}
      dirty={dirty}
    >
      <form id={FORM_ID} noValidate onSubmit={handleSubmit} className="space-y-4">
        <SegmentedControl
          label="Type"
          value={kind}
          disabled={Boolean(contact)}
          onValueChange={setKind}
          options={(Object.keys(contactKinds) as ContactKind[]).map((k) => ({ value: k, label: contactKinds[k].label, icon: contactKinds[k].icon }))}
          className="flex w-full"
        />

        <FormField
          id="contact-value"
          label={kind === "email" ? "Email address" : "Mobile number"}
          required
          hint={meta.field.hint}
          error={errors.value}
          describedBy={duplicate && !errors.value ? "contact-value-duplicate" : undefined}
        >
          {(control) => (
            <Input
              key={kind}
              {...meta.field.input}
              {...control}
              value={value}
              onChange={(event) => {
                setValue(event.target.value);
                setValueLeft(false);
              }}
              onBlur={() => {
                setValueLeft(Boolean(value.trim()));
                if (!validateContact(kind, value)) setValue(formatContactValue(kind, value));
              }}
              className={cn(inputClass, kind === "phone" && "font-mono tabular-nums")}
            />
          )}
        </FormField>
        {duplicate && !errors.value && (
          <p id="contact-value-duplicate" className="-mt-2 flex gap-1.5 text-xs text-warning">
            <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />
            Already saved as “{duplicate.label}”. You can still save a second copy.
          </p>
        )}

        <FormField id="contact-label" label="Label" optional hint="How you'll recognise it, like Personal, Work or Jio" error={errors.label}>
          {(control) => (
            <Input
              {...control}
              placeholder={suggestedContactLabel(kind, value)}
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              maxLength={CONTACT_LABEL_MAX}
              autoComplete="off"
              className={inputClass}
            />
          )}
        </FormField>

        <label htmlFor="contact-primary" className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border bg-card px-4 py-3">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">Primary {meta.short}</span>
            <span id="contact-primary-hint" className="mt-0.5 block text-xs text-muted-foreground">
              {primaryHint}
              {primary && currentPrimary && ` Replaces ${currentPrimary.label}.`}
            </span>
          </span>
          <Switch id="contact-primary" checked={primary} disabled={alreadyPrimary} onCheckedChange={setPrimaryChoice} aria-describedby="contact-primary-hint" />
        </label>

        <Accordion type="multiple" value={sections} onValueChange={setSections} className="rounded-xl border bg-card px-4">
          <DetailAccordionSection value="more" title="More details" icon={NotebookPen}>
            <FormField id="contact-note" label="Note" optional error={errors.note}>
              {(control) => (
                <Textarea
                  {...control}
                  rows={3}
                  placeholder="e.g. Used for bank OTPs"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  maxLength={CONTACT_NOTE_MAX}
                  className="text-base md:text-sm"
                />
              )}
            </FormField>
          </DetailAccordionSection>
        </Accordion>
      </form>
    </FormOverlay>
  );
}
