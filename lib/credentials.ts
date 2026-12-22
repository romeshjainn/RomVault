import { Briefcase, Landmark, Mail, ShoppingBag, Tag, Users, type LucideIcon } from "lucide-react";
import type { Contact, Credential, CredentialCategory, CustomField } from "@/lib/types";
import { formatRelative } from "@/lib/format";
import { normalizeUrl as normalizeSafeUrl, validateUrl } from "@/lib/validation/url";
import { validateCustomField, validateLength, validateNotes, validateTitle } from "@/lib/validation/text";

type CategoryMeta = { label: string; icon: LucideIcon; tint: string };

export const credentialCategories: Record<CredentialCategory, CategoryMeta> = {
  social: { label: "Social", icon: Users, tint: "bg-cat-identity/10 text-cat-identity" },
  banking: { label: "Banking", icon: Landmark, tint: "bg-cat-bank/10 text-cat-bank" },
  work: { label: "Work", icon: Briefcase, tint: "bg-cat-card/10 text-cat-card" },
  shopping: { label: "Shopping", icon: ShoppingBag, tint: "bg-cat-vehicle/10 text-cat-vehicle" },
  email: { label: "Email", icon: Mail, tint: "bg-cat-contact/10 text-cat-contact" },
  custom: { label: "Other", icon: Tag, tint: "bg-cat-document/10 text-cat-document" },
};

export const categoryIds = Object.keys(credentialCategories) as CredentialCategory[];

export type CredentialSort = "name" | "lastUsed";

export function hostOf(url: string) {
  return url
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .split(/[/?#]/)[0];
}

export function normalizeUrl(raw: string) {
  return normalizeSafeUrl(raw) ?? "";
}

export function safeHref(url: string | undefined) {
  return url ? normalizeSafeUrl(url) : null;
}

export function recoveryContactIdsOf(credential: Pick<Credential, "recoveryContactId" | "recoveryContactIds">) {
  const ids = [...(credential.recoveryContactIds ?? []), ...(credential.recoveryContactId ? [credential.recoveryContactId] : [])];
  return [...new Set(ids.filter(Boolean))];
}

export function linkedEmailIdsOf(credential: Pick<Credential, "contactId" | "emailContactIds">, contacts: Pick<Contact, "id" | "kind">[]) {
  if (credential.emailContactIds) return credential.emailContactIds;
  const legacy = contacts.find((contact) => contact.id === credential.contactId);
  return legacy?.kind === "email" ? [legacy.id] : [];
}

export function linkedPhoneIdOf(credential: Pick<Credential, "contactId" | "phoneContactId">, contacts: Pick<Contact, "id" | "kind">[]) {
  if (credential.phoneContactId !== undefined) return credential.phoneContactId;
  const legacy = contacts.find((contact) => contact.id === credential.contactId);
  return legacy?.kind === "phone" ? legacy.id : undefined;
}

export const MISSING_LINK_MS = 1500;

export function touched(credential: Credential): Credential {
  return { ...credential, lastUsedAt: new Date().toISOString() };
}

export function lastUsedLabel(iso?: string) {
  if (!iso) return "Never used";
  const label = formatRelative(iso);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

const SECOND_LEVEL = /^(co|com|net|org|gov|ac|edu)$/;

export function platformKey(credential: Pick<Credential, "url" | "name">) {
  const host = hostOf(credential.url).toLowerCase().split(":")[0];
  if (!host) return `name:${credential.name.trim().toLowerCase()}`;
  if (/^[\d.]+$/.test(host)) return host;
  const parts = host.split(".");
  const size = parts.length > 2 && SECOND_LEVEL.test(parts[parts.length - 2]) ? 3 : 2;
  return parts.slice(-size).join(".");
}

export function siteNameFromUrl(url: string) {
  const host = hostOf(url);
  if (!/^[^\s.]+(\.[^\s.]+)+$/.test(host) || /^[\d.:]+$/.test(host)) return "";
  const label = platformKey({ url, name: "" }).split(".")[0];
  return label.charAt(0).toUpperCase() + label.slice(1);
}

const CATEGORY_HINTS: [CredentialCategory, RegExp][] = [
  ["email", /gmail|outlook|hotmail|protonmail|proton\.me|zoho\.com\/mail|(^|\.)mail\./],
  ["banking", /bank|hdfc|icici|(^|\.)sbi\.|onlinesbi|kotak|paytm|phonepe|zerodha|groww|paypal/],
  ["shopping", /amazon|flipkart|myntra|meesho|ajio|nykaa|swiggy|zomato|ebay/],
  ["social", /facebook|instagram|twitter|(^|\.)x\.com|reddit|snapchat|pinterest|whatsapp|telegram|discord/],
  ["work", /linkedin|slack|github|gitlab|atlassian|notion|figma|zoom\.us|office\.com|naukri/],
];

export function categoryFromUrl(url: string): CredentialCategory | undefined {
  const value = url.trim().toLowerCase().replace(/^https?:\/\//, "");
  return CATEGORY_HINTS.find(([, pattern]) => pattern.test(value))?.[0];
}

export type PlatformGroup = { key: string; name: string; credentials: Credential[] };

function latestUse(items: Credential[]) {
  return items.reduce((latest, c) => ((c.lastUsedAt ?? "") > latest ? (c.lastUsedAt ?? "") : latest), "");
}

export function sortCredentials(list: Credential[], sort: CredentialSort) {
  return [...list].sort((a, b) =>
    sort === "lastUsed"
      ? (b.lastUsedAt ?? "").localeCompare(a.lastUsedAt ?? "") || a.name.localeCompare(b.name)
      : a.name.localeCompare(b.name)
  );
}

export function groupByPlatform(list: Credential[], sort: CredentialSort) {
  const groups = new Map<string, Credential[]>();
  sortCredentials(list, sort).forEach((credential) => {
    const key = platformKey(credential);
    groups.set(key, [...(groups.get(key) ?? []), credential]);
  });
  return [...groups.entries()]
    .map(([key, items]): PlatformGroup | Credential =>
      items.length === 1
        ? items[0]
        : { key, name: [...items].sort((a, b) => a.name.length - b.name.length)[0].name, credentials: items }
    )
    .sort((a, b) => {
      if (sort === "lastUsed") {
        const use = (item: PlatformGroup | Credential) => ("credentials" in item ? latestUse(item.credentials) : (item.lastUsedAt ?? ""));
        const diff = use(b).localeCompare(use(a));
        if (diff) return diff;
      }
      return a.name.localeCompare(b.name);
    });
}

export function matchesQuery(credential: Credential, query: string) {
  if (!query) return true;
  return [
    credential.name,
    credential.username,
    credential.url,
    credential.notes ?? "",
    credentialCategories[credential.category].label,
    ...credential.customFields.flatMap((field) => [field.label, field.value]),
  ].some((value) => value.toLowerCase().includes(query));
}

export const USERNAME_MAX_LENGTH = 256;
export const PASSWORD_MAX_LENGTH = 1024;

export type CredentialField = "name" | "url" | "username" | "password" | "notes" | "customFields";
export type CredentialFieldErrors = Partial<Record<CredentialField, string>>;

export function validateCredentialFields(values: {
  name: string;
  url: string;
  username: string;
  password: string;
  notes: string;
  customFields: CustomField[];
}): { errors: CredentialFieldErrors; customFieldIndex: number | null } {
  const errors: CredentialFieldErrors = {};
  const name = validateTitle(values.name);
  if (name) errors.name = values.name.trim() ? name : "Give this login a name so you can find it later.";
  const url = validateUrl(values.url);
  if (url) errors.url = url;
  const username = validateLength(values.username, USERNAME_MAX_LENGTH);
  if (username) errors.username = username;
  if (!values.password) errors.password = "Enter a password or generate one.";
  else if (values.password.length > PASSWORD_MAX_LENGTH) errors.password = `Passwords can be up to ${PASSWORD_MAX_LENGTH} characters.`;
  const notes = validateNotes(values.notes);
  if (notes) errors.notes = notes;
  let customFieldIndex: number | null = null;
  values.customFields.some((field, index) => {
    const result = validateCustomField(field);
    const message = result.label ?? result.value;
    if (!message) return false;
    customFieldIndex = index;
    errors.customFields = `Custom field ${index + 1}: ${message}`;
    return true;
  });
  return { errors, customFieldIndex };
}

export type ContactLinkRole = "sign-in" | "recovery" | "two-factor";

export function credentialLinksOfContact(
  credentials: Credential[],
  contacts: Pick<Contact, "id" | "kind">[],
  contactId: string
): { credential: Credential; roles: ContactLinkRole[] }[] {
  const found: { credential: Credential; roles: ContactLinkRole[] }[] = [];
  for (const credential of credentials) {
    const roles: ContactLinkRole[] = [];
    if (credential.contactId === contactId || linkedEmailIdsOf(credential, contacts).includes(contactId) || linkedPhoneIdOf(credential, contacts) === contactId) {
      roles.push("sign-in");
    }
    if (recoveryContactIdsOf(credential).includes(contactId)) roles.push("recovery");
    if (credential.twoFactor && credential.twoFactorContactId === contactId) roles.push("two-factor");
    if (roles.length > 0) found.push({ credential, roles });
  }
  return found.sort((a, b) => a.credential.name.localeCompare(b.credential.name));
}

export const contactLinkRoleLabels: Record<ContactLinkRole, string> = {
  "sign-in": "Sign-in",
  recovery: "Recovery",
  "two-factor": "Two-factor codes",
};
