"use client";

import { CalendarClock, Ellipsis, ExternalLink, ListPlus, Lock, Pencil, ShieldAlert, Pin, PinOff, StickyNote, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Contact, Credential } from "@/lib/types";
import type { CredentialHealth } from "@/lib/password-health";
import { PASSWORD_MAX_AGE_DAYS } from "@/lib/password-health";
import { credentialCategories, hostOf, lastUsedLabel, linkedEmailIdsOf, linkedPhoneIdOf, recoveryContactIdsOf, safeHref } from "@/lib/credentials";
import { formatDate, formatDateTime } from "@/lib/format";
import { byId } from "@/lib/selectors";
import { useVault } from "@/lib/vault-store";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CopyField } from "@/components/common/copy-field";
import { DetailOverlay } from "@/components/common/detail-overlay";
import { DetailAccordion, DetailAccordionSection } from "@/components/common/detail-accordion";
import { SiteMark } from "@/components/passwords/site-mark";
import { PasswordField } from "@/components/passwords/password-field";
import { RelatedItemsSection } from "@/components/relations/related-items-section";

type CredentialDetailProps = {
  credential: Credential;
  health?: CredentialHealth;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: () => void;
  onChangePassword?: () => void;
  onDelete: () => void;
  onTogglePin: () => void;
  onUsed: () => void;
};

function MetaRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-10 items-center justify-between gap-3 py-1.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-right text-sm font-medium tabular-nums">{children}</dd>
    </div>
  );
}

export function CredentialDetail({ credential, health, open, onOpenChange, onEdit, onChangePassword, onDelete, onTogglePin, onUsed }: CredentialDetailProps) {
  const { contacts, credentials, actions } = useVault();
  const href = safeHref(credential.url);
  const host = hostOf(href ?? credential.url);
  const reusedNames = (health?.reusedWith ?? []).map((id) => byId(credentials, id)?.name).filter((name): name is string => Boolean(name));
  const ageYears = health?.ageDays ? Math.floor(health.ageDays / 365) : 0;
  const category = credentialCategories[credential.category];
  const CategoryIcon = category.icon;
  const recoveryContacts = recoveryContactIdsOf(credential)
    .map((id) => byId(contacts, id))
    .filter((contact): contact is Contact => Boolean(contact));
  const twoFactorContact = byId(contacts, credential.twoFactorContactId);
  const usernameContact = byId(contacts, credential.contactId);
  const linkedEmails = linkedEmailIdsOf(credential, contacts)
    .map((id) => byId(contacts, id))
    .filter((contact): contact is Contact => Boolean(contact));
  const linkedPhone = byId(contacts, linkedPhoneIdOf(credential, contacts) ?? undefined);
  const linked = new Map<string, { contact: Contact; roles: string[] }>();
  const addRole = (contact: Contact, role: string) => {
    const entry = linked.get(contact.id) ?? { contact, roles: [] };
    entry.roles.push(role);
    linked.set(contact.id, entry);
  };
  linkedEmails.forEach((contact) => addRole(contact, "Linked email"));
  if (linkedPhone) addRole(linkedPhone, "Mobile number");
  recoveryContacts.forEach((contact) => addRole(contact, contact.kind === "email" ? "Recovery email" : "Recovery phone"));
  const twoFactorStatus = !credential.twoFactor
    ? "Off"
    : credential.twoFactorMethod === "app"
      ? "Authenticator app"
      : twoFactorContact
        ? `On — codes go to ${twoFactorContact.value}`
        : "On";
  const warnings = [
    health?.weak && {
      title: "This password is weak",
      body: `${credential.passwordCheck?.feedback ?? "It's easy to guess."} Generate a stronger one and change it on the site.`,
      tone: "text-destructive",
      surface: "bg-destructive/10",
    },
    health?.reused && {
      title: "This password is reused",
      body: `${reusedNames.length > 0 ? `${reusedNames.slice(0, 3).join(", ")}${reusedNames.length > 3 ? ` and ${reusedNames.length - 3} more` : ""} ${reusedNames.length === 1 ? "uses" : "use"} the same password.` : "Another login uses the same password."} If one site leaks, the others are at risk too.`,
      tone: "text-warning",
      surface: "bg-warning/10",
    },
    health?.old && {
      title: "This password is old",
      body: `Changed ${ageYears > 1 ? `over ${ageYears} years` : `more than ${PASSWORD_MAX_AGE_DAYS} days`} ago. Consider changing it, especially for banking and email.`,
      tone: "text-muted-foreground",
      surface: "bg-muted",
    },
  ].filter((warning) => warning !== undefined && warning !== false);

  return (
    <DetailOverlay
      open={open}
      onOpenChange={onOpenChange}
      header={<SiteMark credential={credential} size="lg" className="mb-2" />}
      title={credential.name}
      description={host || category.label}
      footer={
        <>
          <Button variant="outline" className="h-11 flex-1 md:h-9" onClick={onEdit}>
            <Pencil aria-hidden />
            Edit login
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" className="size-11 shrink-0 md:size-9" aria-label="More actions">
                <Ellipsis aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onSelect={onTogglePin}>
                {credential.favorite ? <PinOff aria-hidden /> : <Pin aria-hidden />}
                {credential.favorite ? "Unpin" : "Pin to top"}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                <Trash2 aria-hidden />
                Delete login
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      }
    >
      <div className="space-y-4">
        {warnings.map((warning) => (
          <div key={warning.title} className={cn("flex items-start gap-3 rounded-xl p-3", warning.surface)}>
            <ShieldAlert className={cn("mt-0.5 size-4 shrink-0", warning.tone)} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{warning.title}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{warning.body}</p>
            </div>
          </div>
        ))}
        {warnings.length > 0 && (
          <Button variant="outline" className="h-11 w-full md:h-9" onClick={onChangePassword ?? onEdit}>
            Update saved password
          </Button>
        )}

        {href && (
          <Button className="h-11 w-full md:h-9" asChild>
            <a href={href} target="_blank" rel="noopener noreferrer" onClick={onUsed}>
              <ExternalLink aria-hidden />
              Open login page
            </a>
          </Button>
        )}

        <dl className="divide-y rounded-xl border bg-card px-4">
          <CopyField label={usernameContact ? `Username · ${usernameContact.label}` : "Username"} value={credential.username || undefined} />
          <PasswordField
            key={`${credential.id}-${open}`}
            password={credential.password}
            reveal={() => actions.reveal("credentials", credential.id).then((full) => full?.password)}
            onCopied={onUsed}
          />
          {credential.url && (
            <div className="flex min-h-12 items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <dt className="text-xs text-muted-foreground">Website</dt>
                <dd className="mt-0.5 truncate text-sm font-medium">{host}</dd>
                {!href && <dd className="text-xs text-muted-foreground">This link can&apos;t be opened safely. Edit it to fix.</dd>}
              </div>
            </div>
          )}
          <CopyField label="Two-factor authentication" value={twoFactorStatus} copyable={false} />
          {[...linked.values()].map(({ contact, roles }) => (
            <CopyField key={contact.id} label={`${roles.join(" + ")} · ${contact.label}`} value={contact.value} mono={contact.kind === "phone"} />
          ))}
        </dl>

        <RelatedItemsSection item={{ collection: "credentials", id: credential.id }} onNavigate={() => onOpenChange(false)} />

        <DetailAccordion>
          {credential.customFields.length > 0 && (
            <DetailAccordionSection value="fields" title="Custom fields" icon={ListPlus} meta={credential.customFields.length}>
              <dl className="divide-y">
                {credential.customFields.map((field) => (
                  <CopyField key={field.id} label={field.label} value={field.value} />
                ))}
              </dl>
            </DetailAccordionSection>
          )}
          {credential.notes && (
            <DetailAccordionSection value="notes" title="Notes" icon={StickyNote}>
              <p className="text-sm whitespace-pre-line">{credential.notes}</p>
            </DetailAccordionSection>
          )}
          <DetailAccordionSection value="details" title="Details" icon={CalendarClock}>
            <dl className="divide-y">
              <MetaRow label="Category">
                <span className="inline-flex items-center gap-1.5">
                  <CategoryIcon className="size-4 text-muted-foreground" aria-hidden />
                  {category.label}
                </span>
              </MetaRow>
              <MetaRow label="Last used">{lastUsedLabel(credential.lastUsedAt)}</MetaRow>
              <MetaRow label="Password changed">{formatDate(credential.passwordChangedAt)}</MetaRow>
              <MetaRow label="Last updated">{formatDateTime(credential.updatedAt)}</MetaRow>
              <MetaRow label="Added">{formatDate(credential.createdAt)}</MetaRow>
            </dl>
          </DetailAccordionSection>
        </DetailAccordion>

        <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          <Lock className="size-3.5" aria-hidden />
          Encrypted in your vault
        </p>
      </div>
    </DetailOverlay>
  );
}
