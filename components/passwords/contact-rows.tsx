"use client";

import { Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Contact } from "@/lib/types";
import { contactLinkRoleLabels, type ContactLinkRole } from "@/lib/credentials";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField, triggerClass } from "@/components/common/form-field";

export const AUTHENTICATOR_APP = "app";

export type ContactRow = { role: Exclude<ContactLinkRole, "two-factor">; contactId: string };

type ContactRowsProps = {
  contacts: Contact[];
  rows: ContactRow[];
  onRowsChange: (rows: ContactRow[]) => void;
  twoFactor: boolean;
  twoFactorTarget: string;
  onTwoFactorTargetChange: (target: string) => void;
  onTwoFactorChange: (on: boolean) => void;
  suggestion?: Contact;
};

function ContactOption({ contact }: { contact: Contact }) {
  return (
    <SelectItem value={contact.id}>
      <span className={cn("truncate", contact.kind === "phone" && "font-mono tabular-nums")}>{contact.value}</span>
      <span className="text-muted-foreground">· {contact.label}</span>
    </SelectItem>
  );
}

export function ContactRows({ contacts, rows, onRowsChange, twoFactor, twoFactorTarget, onTwoFactorTargetChange, onTwoFactorChange, suggestion }: ContactRowsProps) {
  const isPhone = (id: string) => contacts.some((contact) => contact.id === id && contact.kind === "phone");
  const phoneRow = rows.findIndex((row) => row.role === "sign-in" && isPhone(row.contactId));

  function update(index: number, next: ContactRow) {
    onRowsChange(rows.map((row, i) => (i === index ? next : row)));
  }

  function changeRole(index: number, role: ContactLinkRole) {
    const { contactId } = rows[index];
    if (role !== "two-factor") return update(index, { role, contactId });
    onTwoFactorChange(true);
    onTwoFactorTargetChange(contactId);
    onRowsChange(rows.filter((_, i) => i !== index));
  }

  return (
    <FormField
      group
      id="credential-contacts"
      label="Contacts for this login"
      optional
      hint={contacts.length === 0 ? "Add emails and numbers in Emails & mobile to pick them here" : "Sign-in, recovery and two-factor contacts."}
    >
      {twoFactor && (
        <div className="flex flex-wrap items-center gap-2">
          <Select value={twoFactorTarget} onValueChange={onTwoFactorTargetChange}>
            <SelectTrigger id="credential-two-factor-target" aria-label="Two-factor codes go to" className={cn(triggerClass, "min-w-0 md:flex-1")}>
              <SelectValue placeholder="Choose where codes go" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={AUTHENTICATOR_APP}>Authenticator app</SelectItem>
              {contacts.map((contact) => (
                <ContactOption key={contact.id} contact={contact} />
              ))}
            </SelectContent>
          </Select>
          <span className="text-xs text-muted-foreground">{contactLinkRoleLabels["two-factor"]}</span>
        </div>
      )}
      {rows.map((row, index) => {
        const taken = rows.filter((other, i) => i !== index && other.role === row.role).map((other) => other.contactId);
        const options = contacts.filter(
          (contact) => !taken.includes(contact.id) && !(row.role === "sign-in" && contact.kind === "phone" && phoneRow >= 0 && phoneRow !== index)
        );
        const signInBlocked = isPhone(row.contactId) && phoneRow >= 0 && phoneRow !== index;
        return (
          <div key={index} className="flex flex-wrap gap-2 md:flex-nowrap">
            <Select value={row.contactId} onValueChange={(contactId) => update(index, { ...row, contactId })}>
              <SelectTrigger aria-label={`Contact ${index + 1}`} className={cn(triggerClass, "min-w-0 md:flex-1")}>
                <SelectValue placeholder="Choose an email or number" />
              </SelectTrigger>
              <SelectContent>
                {options.map((contact) => (
                  <ContactOption key={contact.id} contact={contact} />
                ))}
              </SelectContent>
            </Select>
            <Select value={row.role} onValueChange={(role) => changeRole(index, role as ContactLinkRole)}>
              <SelectTrigger aria-label={`Role of contact ${index + 1}`} className={cn(triggerClass, "min-w-0 flex-1 md:w-44 md:flex-none")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(contactLinkRoleLabels) as ContactLinkRole[])
                  .filter((role) => (role !== "sign-in" || !signInBlocked) && (role !== "two-factor" || (!twoFactor && Boolean(row.contactId))))
                  .map((role) => (
                    <SelectItem key={role} value={role}>
                      {contactLinkRoleLabels[role]}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-11 shrink-0 md:size-9"
              aria-label={`Remove contact ${index + 1}`}
              onClick={() => onRowsChange(rows.filter((_, i) => i !== index))}
            >
              <X aria-hidden />
            </Button>
          </div>
        );
      })}
      {contacts.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="ghost"
            className="h-11 px-2 text-primary hover:text-primary md:h-9"
            disabled={rows.some((row) => !row.contactId)}
            onClick={() => onRowsChange([...rows, { role: "sign-in", contactId: "" }])}
          >
            <Plus aria-hidden />
            Add contact
          </Button>
          {suggestion && (
            <Button type="button" variant="outline" className="h-11 rounded-full md:h-9" onClick={() => onRowsChange([...rows, { role: "sign-in", contactId: suggestion.id }])}>
              <Plus aria-hidden />
              <span className="font-mono tabular-nums">{suggestion.value}</span>
            </Button>
          )}
        </div>
      )}
    </FormField>
  );
}
