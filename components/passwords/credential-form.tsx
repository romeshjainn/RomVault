"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ClipboardPaste, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { Contact, Credential, CredentialCategory, CustomField } from "@/lib/types";
import { newId, nowIso } from "@/lib/format";
import {
  categoryFromUrl,
  categoryIds,
  credentialCategories,
  linkedEmailIdsOf,
  linkedPhoneIdOf,
  normalizeUrl,
  PASSWORD_MAX_LENGTH,
  recoveryContactIdsOf,
  siteNameFromUrl,
  USERNAME_MAX_LENGTH,
  validateCredentialFields,
  type CredentialField as FieldKey,
  type CredentialFieldErrors,
} from "@/lib/credentials";
import { findReuse } from "@/lib/password-health";
import { TEXT_LIMITS, urlField, validateUrl } from "@/lib/validation";
import { useVault } from "@/lib/vault-store";
import { usePersonalDetails } from "@/lib/personal/context";
import { factsFor } from "@/lib/personal/details";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField, triggerClass } from "@/components/common/form-field";
import { SecretInput } from "@/components/common/secret-input";
import { CustomFieldsEditor } from "@/components/common/custom-fields-editor";
import { useChangedSinceMount, useReportUnsaved } from "@/components/common/form-overlay";
import { SiteMark } from "@/components/passwords/site-mark";
import { StrengthMeter } from "@/components/passwords/strength-meter";
import { PasswordGenerator } from "@/components/passwords/password-generator";
import { UsernameField } from "@/components/passwords/username-field";
import { PersonalSuggestions } from "@/components/personal/personal-suggestions";
import { findContactByValue } from "@/components/contacts/contact-kinds";
import { AUTHENTICATOR_APP, ContactRows, type ContactRow } from "@/components/passwords/contact-rows";
import { FormSection } from "@/components/passwords/form-section";

export const CREDENTIAL_FORM_ID = "credential-form";

type CredentialFormProps = {
  credential?: Credential;
  contacts: Contact[];
  credentials?: Credential[];
  initialPassword?: string;
  changingPassword?: boolean;
  onSave: (credential: Credential) => void;
};

type Errors = CredentialFieldErrors;

const FIELD_IDS: Record<FieldKey, string> = {
  name: "credential-name",
  url: "credential-url",
  username: "credential-username",
  password: "credential-password",
  notes: "credential-notes",
  customFields: "credential-custom-fields",
};
const FIELD_ORDER: FieldKey[] = ["url", "name", "username", "password", "notes", "customFields"];

export function CredentialForm({ credential: c, contacts, credentials = [], initialPassword = "", changingPassword = false, onSave }: CredentialFormProps) {
  const { actions } = useVault();
  const details = usePersonalDetails();
  const ownContacts = factsFor(details, "email", "phone", "altPhone");
  const [name, setName] = useState(c?.name ?? "");
  const [url, setUrl] = useState(c?.url ?? "");
  const [username, setUsername] = useState(c?.username ?? "");
  const sealed = c?.password ?? "";
  const [original, setOriginal] = useState(c ? sealed : initialPassword);
  const [password, setPassword] = useState(c ? sealed : initialPassword);
  const [unsealing, setUnsealing] = useState(Boolean(c && sealed));
  const [category, setCategory] = useState<CredentialCategory>(c?.category ?? "custom");
  const emailContacts = contacts.filter((contact) => contact.kind === "email");
  const phoneContacts = contacts.filter((contact) => contact.kind === "phone");
  const primaryPhoneId =
    factsFor(details, "phone")[0]?.contactId ?? phoneContacts.find((contact) => contact.primary)?.id ?? (phoneContacts.length === 1 ? phoneContacts[0].id : undefined);
  const [contactRows, setContactRows] = useState<ContactRow[]>(() => {
    if (!c) return [];
    const phoneId = linkedPhoneIdOf(c, contacts);
    return [
      ...[...linkedEmailIdsOf(c, contacts), ...(phoneId ? [phoneId] : [])].map((contactId): ContactRow => ({ role: "sign-in", contactId })),
      ...recoveryContactIdsOf(c).map((contactId): ContactRow => ({ role: "recovery", contactId })),
    ].filter((row) => contacts.some((contact) => contact.id === row.contactId));
  });
  const [twoFactor, setTwoFactor] = useState(c?.twoFactor ?? false);
  const [twoFactorTarget, setTwoFactorTarget] = useState(c?.twoFactorMethod === "app" ? AUTHENTICATOR_APP : (c?.twoFactorContactId ?? ""));
  const [favorite, setFavorite] = useState(c?.favorite ?? false);
  const [notes, setNotes] = useState(c?.notes ?? "");
  const [customFields, setCustomFields] = useState<CustomField[]>(c?.customFields ?? []);
  const [generatorOpen, setGeneratorOpen] = useState(changingPassword);
  const [errors, setErrors] = useState<Errors>({});
  const [suggestedName, setSuggestedName] = useState("");
  const [categoryTouched, setCategoryTouched] = useState(Boolean(c));
  const changed = useChangedSinceMount({
    name,
    url,
    username,
    category,
    contactRows,
    twoFactor,
    twoFactorTarget,
    favorite,
    notes,
    customFields,
  });
  useReportUnsaved(changed || password !== original || (Boolean(initialPassword) && password === initialPassword));

  const credentialId = c?.id;
  useEffect(() => {
    if (!credentialId || !sealed) return;
    let active = true;
    actions
      .reveal("credentials", credentialId)
      .catch(() => null)
      .then((full) => {
        if (!active) return;
        if (full?.password) {
          setOriginal(full.password);
          setPassword(full.password);
        } else {
          toast.error("Couldn't open the saved password", { description: "Leave it as it is to keep it, or type a new one." });
        }
        setUnsealing(false);
      });
    return () => {
      active = false;
    };
  }, [actions, credentialId, sealed]);

  useEffect(() => {
    if (!changingPassword || unsealing) return;
    const frame = window.requestAnimationFrame(() => document.getElementById(FIELD_IDS.password)?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [changingPassword, unsealing]);

  const keepingSealed = Boolean(sealed) && original === sealed && password === sealed;
  const typedPassword = keepingSealed ? "" : password;

  const keptContact = c?.contactId && username === c.username ? contacts.find((contact) => contact.id === c.contactId) : undefined;
  const linkedContact = keptContact ?? findContactByValue(contacts, username);
  const signInIds = contactRows.filter((row) => row.role === "sign-in").map((row) => row.contactId);
  const keptRecoveryIds = [...new Set(contactRows.filter((row) => row.role === "recovery" && row.contactId).map((row) => row.contactId))];
  const keptEmailIds = [...new Set(signInIds.filter((id) => emailContacts.some((contact) => contact.id === id)))];
  const keptPhoneId = signInIds.find((id) => phoneContacts.some((contact) => contact.id === id)) ?? null;
  const suggestion = keptPhoneId ? undefined : phoneContacts.find((contact) => contact.id === primaryPhoneId);
  const twoFactorContact = twoFactorTarget && twoFactorTarget !== AUTHENTICATOR_APP ? contacts.find((contact) => contact.id === twoFactorTarget) : undefined;
  const twoFactorMethod = twoFactorTarget === AUTHENTICATOR_APP ? "app" : twoFactorContact ? "contact" : undefined;
  const reusedBy = findReuse(typedPassword, credentials, c?.id);
  const normalizedUrl = url.trim() && !errors.url ? normalizeUrl(url) : "";

  function clearError(key: FieldKey) {
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  function checkField(key: FieldKey, value: string) {
    if (!value.trim()) return;
    const { errors: found } = validateCredentialFields({ name, url, username, password, notes, customFields: [] });
    setErrors((prev) => ({ ...prev, [key]: found[key] }));
  }

  function changeUrl(value: string) {
    setUrl(value);
    clearError("url");
    if (c) return;
    const suggestion = siteNameFromUrl(value);
    if (suggestion && (!name.trim() || name === suggestedName)) {
      setName(suggestion);
      setSuggestedName(suggestion);
      clearError("name");
    }
    const detected = categoryFromUrl(value);
    if (detected && !categoryTouched) setCategory(detected);
  }

  function leaveField(event: React.FocusEvent<HTMLFormElement>) {
    if (event.target.id === FIELD_IDS.username) checkField("username", username);
  }

  function changePassword(value: string) {
    if (keepingSealed) setPassword(value.startsWith(sealed) ? value.slice(sealed.length) : sealed.startsWith(value) ? "" : value);
    else setPassword(value);
    clearError("password");
  }

  async function pastePassword() {
    try {
      const text = (await navigator.clipboard.readText()).replace(/[\r\n]+$/, "");
      if (!text) {
        toast("Your clipboard is empty");
        return;
      }
      setPassword(text);
      clearError("password");
    } catch {
      toast.error("Couldn't read the clipboard", { description: "Press and hold the password box, then choose Paste." });
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { errors: next, customFieldIndex } = validateCredentialFields({ name, url, username, password, notes, customFields });
    setErrors(next);
    const first = FIELD_ORDER.find((key) => next[key]);
    if (first) {
      window.requestAnimationFrame(() => {
        const target =
          first === "customFields" && customFieldIndex !== null
            ? document.querySelector<HTMLElement>(`[aria-label="Custom field ${customFieldIndex + 1} name"]`)
            : document.getElementById(FIELD_IDS[first]);
        target?.focus();
      });
      return;
    }

    const now = nowIso();
    onSave({
      ...c,
      id: c?.id ?? newId("pw"),
      name: name.trim(),
      url: normalizeUrl(url),
      username: username.trim(),
      contactId: linkedContact?.id,
      emailContactIds: keptEmailIds,
      phoneContactId: keptPhoneId,
      recoveryContactId: undefined,
      recoveryContactIds: keptRecoveryIds.length > 0 ? keptRecoveryIds : undefined,
      twoFactor: twoFactor || undefined,
      twoFactorMethod: twoFactor ? twoFactorMethod : undefined,
      twoFactorContactId: twoFactor ? twoFactorContact?.id : undefined,
      password,
      category,
      favorite,
      notes: notes.trim() || undefined,
      customFields: customFields
        .filter((field) => field.label.trim() || field.value.trim())
        .map((field) => ({ ...field, label: field.label.trim(), value: field.value.trim() })),
      createdAt: c?.createdAt ?? now,
      updatedAt: now,
      passwordChangedAt: c && original === password ? c.passwordChangedAt : now,
    });
  }

  return (
    <form id={CREDENTIAL_FORM_ID} onSubmit={handleSubmit} onBlur={leaveField} className="space-y-6" noValidate>
      <FormSection id="credential-section-sign-in" title="Sign-in">
        <FormField
          id={FIELD_IDS.url}
          label="Website"
          optional
          error={errors.url}
          hint={normalizedUrl && normalizedUrl !== url.trim() ? `Saved as ${normalizedUrl}` : "We'll suggest the name from this."}
        >
          {(control) => (
            <Input
              {...urlField.input}
              {...control}
              value={url}
              onChange={(event) => changeUrl(event.target.value)}
              enterKeyHint="next"
              onBlur={() => {
                const error = validateUrl(url);
                if (error) setErrors((prev) => ({ ...prev, url: error }));
              }}
              placeholder="netflix.com"
              className="h-11 text-base md:h-9 md:text-sm"
            />
          )}
        </FormField>

        <FormField id={FIELD_IDS.name} label="Name" required error={errors.name}>
          {(control) => (
            <div className="flex items-center gap-3">
              <SiteMark credential={{ name: name || "?", category, url }} />
              <Input
                {...control}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  clearError("name");
                }}
                onBlur={() => checkField("name", name)}
                enterKeyHint="next"
                placeholder="e.g. Netflix"
                maxLength={TEXT_LIMITS.title}
                autoComplete="off"
                className="h-11 flex-1 text-base md:h-9 md:text-sm"
              />
            </div>
          )}
        </FormField>

        <FormField
          id={FIELD_IDS.username}
          label="Username or email"
          optional
          error={errors.username}
          hint={
            linkedContact
              ? `Linked to your ${linkedContact.label} ${linkedContact.kind === "email" ? "email" : "number"}`
              : contacts.length > 0
                ? "Type it, or pick one of your emails or numbers"
                : "The email, number or username you sign in with"
          }
        >
          {(control) => (
            <>
              <UsernameField
                {...control}
                value={username}
                onChange={(value) => {
                  setUsername(value);
                  clearError("username");
                }}
                contacts={contacts}
                maxLength={USERNAME_MAX_LENGTH}
              />
              <PersonalSuggestions
                facts={ownContacts}
                value={username}
                onPick={(fact) => {
                  setUsername(fact.value);
                  clearError("username");
                }}
              />
            </>
          )}
        </FormField>

        <FormField
          id={FIELD_IDS.password}
          label="Password"
          required
          error={errors.password}
          hint={unsealing ? "Opening your saved password…" : undefined}
          describedBy={reusedBy.length > 0 ? "credential-password-reuse" : undefined}
        >
          {(control) => (
            <div className="flex gap-2">
              <div className="min-w-0 flex-1">
                <SecretInput
                  {...control}
                  label="Password"
                  value={password}
                  mono
                  onChange={(event) => changePassword(event.target.value)}
                  onBlur={() => checkField("password", password)}
                  disabled={unsealing}
                  enterKeyHint="done"
                  placeholder="Type it here"
                  autoComplete="new-password"
                  maxLength={PASSWORD_MAX_LENGTH}
                />
              </div>
              <Button type="button" variant="outline" size="icon" className="size-11 shrink-0 md:size-9" aria-label="Paste password" title="Paste password" disabled={unsealing} onClick={() => void pastePassword()}>
                <ClipboardPaste aria-hidden />
              </Button>
              <Button
                type="button"
                variant="outline"
                aria-expanded={generatorOpen}
                aria-controls="credential-generator"
                disabled={unsealing}
                onClick={() => setGeneratorOpen((value) => !value)}
                className={cn("h-11 shrink-0 md:h-9", generatorOpen && "border-primary text-primary hover:text-primary")}
              >
                <Wand2 aria-hidden />
                Generate
              </Button>
            </div>
          )}
        </FormField>
        <div className="-mt-2 space-y-1.5">
          <StrengthMeter password={typedPassword} showFeedback />
          {reusedBy.length > 0 && (
            <p id="credential-password-reuse" className="flex gap-1.5 text-xs text-warning">
              <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />
              <span>
                Same password as {reusedBy.slice(0, 2).map((other) => other.name).join(", ")}
                {reusedBy.length > 2 ? ` and ${reusedBy.length - 2} more` : ""}. Use a unique one for each site.
              </span>
            </p>
          )}
        </div>

        {generatorOpen && (
          <div
            id="credential-generator"
            className="rounded-xl border bg-subtle p-3 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 motion-safe:duration-200"
          >
            <PasswordGenerator
              onUse={(value) => {
                setPassword(value);
                setGeneratorOpen(false);
                clearError("password");
                window.requestAnimationFrame(() => document.getElementById(FIELD_IDS.password)?.focus());
              }}
            />
          </div>
        )}

      </FormSection>

      <FormSection id="credential-section-recovery" title="Recovery and 2FA">
        <label htmlFor="credential-two-factor" className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border bg-card px-4 py-3">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">Two-factor authentication</span>
            <span id="credential-two-factor-hint" className="mt-0.5 block text-xs text-muted-foreground">
              The site asks for a code after your password.
            </span>
          </span>
          <Switch id="credential-two-factor" checked={twoFactor} onCheckedChange={setTwoFactor} aria-describedby="credential-two-factor-hint" />
        </label>

        <ContactRows
          contacts={contacts}
          rows={contactRows}
          onRowsChange={setContactRows}
          twoFactor={twoFactor}
          twoFactorTarget={twoFactorMethod ? twoFactorTarget : ""}
          onTwoFactorTargetChange={setTwoFactorTarget}
          onTwoFactorChange={setTwoFactor}
          suggestion={suggestion}
        />

      </FormSection>

      <FormSection id="credential-section-organise" title="Organise">
        <FormField id="credential-category" label="Category">
          <Select
            value={category}
            onValueChange={(value) => {
              setCategory(value as CredentialCategory);
              setCategoryTouched(true);
            }}
          >
            <SelectTrigger id="credential-category" className={triggerClass}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {categoryIds.map((id) => {
                const Icon = credentialCategories[id].icon;
                return (
                  <SelectItem key={id} value={id}>
                    <Icon aria-hidden />
                    {credentialCategories[id].label}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </FormField>

        <label htmlFor="credential-favorite" className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border bg-card px-4 py-3">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">Pin to top</span>
            <span id="credential-favorite-hint" className="mt-0.5 block text-xs text-muted-foreground">
              Pinned logins show first on Passwords.
            </span>
          </span>
          <Switch id="credential-favorite" checked={favorite} onCheckedChange={setFavorite} aria-describedby="credential-favorite-hint" />
        </label>

        <FormField id={FIELD_IDS.notes} label="Notes" optional error={errors.notes}>
          {(control) => (
            <Textarea
              {...control}
              value={notes}
              onBlur={() => checkField("notes", notes)}
              onChange={(event) => {
                setNotes(event.target.value);
                clearError("notes");
              }}
              placeholder="Security questions, PIN hints, recovery steps…"
              rows={3}
              className="text-base md:text-sm"
            />
          )}
        </FormField>
        <div id={FIELD_IDS.customFields} className="space-y-1.5">
          <CustomFieldsEditor
            fields={customFields}
            onChange={(fields) => {
              setCustomFields(fields);
              clearError("customFields");
            }}
            invalid={Boolean(errors.customFields)}
            errorId="custom-fields-error"
          />
          {errors.customFields && (
            <p id="custom-fields-error" role="alert" className="text-xs text-destructive">
              {errors.customFields}
            </p>
          )}
        </div>
      </FormSection>
    </form>
  );
}
