import { linkedInsuranceDocument } from "@/lib/vehicles";
import type { LucideIcon } from "lucide-react";
import { Car, CreditCard, FileText, WalletCards } from "lucide-react";
import type { BankAccount, Contact, ItemRef, Share, VaultDocument } from "@/lib/types";
import type { ItemMeta, VaultState } from "@/lib/vault-store";
import { cardExpiryIso } from "@/lib/cards";
import { bankNameOf } from "@/lib/banks";
import { EXPIRY_WINDOW_DAYS, endingOf, getExpiryStatus, plural, type ExpiryStatus } from "@/lib/format";
import { LINKABLE_COLLECTIONS, collectionMeta, describeItem, hrefForItem, refKey, type LinkableItem } from "@/lib/relations";

export function byId<T extends { id: string }>(items: T[], id?: string) {
  return id ? items.find((item) => item.id === id) : undefined;
}

export function contactValue(state: Pick<VaultState, "contacts">, id?: string) {
  return byId(state.contacts, id)?.value ?? "";
}

export function accountLabel(account: BankAccount) {
  return `${account.nickname || bankNameOf(account.bank, account.bankName)}${endingOf(account.accountNumber)}`;
}

export function cardsForAccount(state: Pick<VaultState, "debitCards">, accountId: string) {
  return state.debitCards.filter((card) => card.accountId === accountId);
}

export function getLicence(state: Pick<VaultState, "documents">) {
  return state.documents.find((doc) => doc.type === "driving-license");
}

export function isShareLive(share: Share) {
  return share.status === "active";
}

export function sharesForDocument(state: Pick<VaultState, "shares">, documentId: string) {
  return state.shares.filter((share) => share.documentIds.includes(documentId));
}

export function shareDocuments(state: Pick<VaultState, "documents">, share: Share): VaultDocument[] {
  return share.documentIds.map((id) => byId(state.documents, id)).filter((doc): doc is VaultDocument => Boolean(doc));
}

export type ContactUsage = { label: string; href: string };

export function contactUsage(state: VaultState, contact: Contact): ContactUsage[] {
  const uses: ContactUsage[] = [];
  const { profile } = state;
  if ([profile.emailId, profile.phoneId, profile.altPhoneId].includes(contact.id)) uses.push({ label: "Your profile", href: "/settings/profile" });
  for (const account of state.bankAccounts) {
    if (account.mobileId === contact.id || account.emailId === contact.id)
      uses.push({ label: `${bankNameOf(account.bank, account.bankName)} account`, href: `/bank-accounts?id=${account.id}` });
  }
  for (const c of state.credentials) {
    if (c.contactId === contact.id || c.emailContactIds?.includes(contact.id) || c.phoneContactId === contact.id)
      uses.push({ label: `${c.name} login`, href: `/passwords?id=${c.id}` });
    else if (c.recoveryContactId === contact.id || c.recoveryContactIds?.includes(contact.id))
      uses.push({ label: `${c.name} recovery`, href: `/passwords?id=${c.id}` });
    else if (c.twoFactorContactId === contact.id) uses.push({ label: `${c.name} two-factor codes`, href: `/passwords?id=${c.id}` });
  }
  return uses;
}

export function isProfileContact(state: Pick<VaultState, "profile">, contactId: string) {
  const { profile } = state;
  return [profile.emailId, profile.phoneId, profile.altPhoneId].includes(contactId);
}

export function getCounts(state: VaultState): Record<string, number> {
  return {
    "/documents": state.documents.length,
    "/vehicle": state.vehicles.length,
    "/shared": state.shares.filter(isShareLive).length,
    "/notes": state.notes.length,
    "/notes/dates": state.reminders.length,
    "/bank-accounts": state.bankAccounts.length,
    "/debit-cards": state.debitCards.length,
    "/credit-cards": state.creditCards.length,
    "/passwords": state.credentials.length,
    "/emails-mobile": state.contacts.length,
  };
}

export function totalItems(state: VaultState) {
  return Object.entries(getCounts(state))
    .filter(([href]) => href !== "/shared")
    .reduce((sum, [, count]) => sum + count, state.holdings.length);
}

export type ExpiringItem = {
  id: string;
  title: string;
  subtitle: string;
  date: string;
  status: ExpiryStatus;
  href: string;
  icon: LucideIcon;
};

const VEHICLE_DOC_FIELD = { rc: "registration", insurance: "insurance", puc: "puc" } as const;

function reminderWindow(reminderDays: number | undefined, fallback: number) {
  return typeof reminderDays === "number" && Number.isFinite(reminderDays) && reminderDays >= 0 ? Math.floor(reminderDays) : fallback;
}

export function getExpiringItems(state: VaultState, windowDays = EXPIRY_WINDOW_DAYS): ExpiringItem[] {
  const items: ExpiringItem[] = [];
  const push = (item: Omit<ExpiringItem, "status">, window = windowDays) => {
    const status = getExpiryStatus(item.date);
    if (!status || status.days > window) return;
    const due: ExpiryStatus =
      status.tone === "valid" ? { tone: "upcoming", days: status.days, label: `Expires in ${plural(status.days, "day")}` } : status;
    items.push({ ...item, status: due });
  };

  for (const doc of state.documents) {
    if (!doc.expiresOn) continue;
    const { title, subtitle } = describeItem(state, "documents", doc);
    push(
      { id: doc.id, title, subtitle, date: doc.expiresOn, href: hrefForItem({ collection: "documents", id: doc.id }), icon: FileText },
      reminderWindow(doc.reminderDays, windowDays)
    );
  }
  for (const vehicle of state.vehicles) {
    const name = describeItem(state, "vehicles", vehicle).title;
    const href = hrefForItem({ collection: "vehicles", id: vehicle.id });
    const tracked: Record<keyof typeof VEHICLE_DOC_FIELD, string | undefined> = {
      rc: vehicle.registration?.validTill,
      insurance: vehicle.insurance?.validTill,
      puc: vehicle.fuel === "Electric" ? undefined : vehicle.puc?.validTill,
    };
    const linked = linkedInsuranceDocument(vehicle, state.documents);
    if (tracked.insurance) push({ id: `${vehicle.id}-ins`, title: `${name} insurance`, subtitle: vehicle.insurance.provider || "Insurance", date: tracked.insurance, href, icon: Car }, linked && reminderWindow(linked.reminderDays, windowDays));
    if (tracked.puc) push({ id: `${vehicle.id}-puc`, title: `${name} PUC`, subtitle: vehicle.registrationNumber || "Pollution certificate", date: tracked.puc, href, icon: Car });
    if (tracked.rc) push({ id: `${vehicle.id}-rc`, title: `${name} registration`, subtitle: vehicle.registrationNumber || "Registration", date: tracked.rc, href, icon: Car });
    for (const file of vehicle.documents ?? []) {
      if (!file.expiresOn) continue;
      const kind = file.kind in VEHICLE_DOC_FIELD ? (file.kind as keyof typeof VEHICLE_DOC_FIELD) : null;
      if (kind && tracked[kind] === file.expiresOn) continue;
      if (kind === "puc" && vehicle.fuel === "Electric") continue;
      push({ id: `${vehicle.id}-doc-${file.id}`, title: `${name} · ${file.title || "Document"}`, subtitle: "Vehicle document", date: file.expiresOn, href, icon: Car });
    }
  }
  for (const card of state.debitCards) {
    const date = cardExpiryIso(card.expiry);
    if (!date) continue;
    const { title, subtitle } = describeItem(state, "debitCards", card);
    push({ id: card.id, title, subtitle, date, href: hrefForItem({ collection: "debitCards", id: card.id }), icon: WalletCards });
  }
  for (const card of state.creditCards) {
    const date = cardExpiryIso(card.expiry);
    if (!date) continue;
    const { title, subtitle } = describeItem(state, "creditCards", card);
    push({ id: card.id, title, subtitle, date, href: hrefForItem({ collection: "creditCards", id: card.id }), icon: CreditCard });
  }

  return items.sort((a, b) => a.status.days - b.status.days || a.title.localeCompare(b.title));
}

export type RecentActivity = "added" | "updated" | "opened";

export type RecentItem = {
  id: string;
  ref: ItemRef;
  title: string;
  section: string;
  at: string;
  activity: RecentActivity;
  href: string;
  icon: LucideIcon;
  tint: string;
};

export function getRecentItems(state: VaultState, meta: Readonly<Record<string, ItemMeta>>, limit = 6): RecentItem[] {
  const items: RecentItem[] = [];
  for (const collection of LINKABLE_COLLECTIONS) {
    const info = collectionMeta[collection];
    for (const item of state[collection] as LinkableItem[]) {
      const entry = meta[item.id];
      if (!entry) continue;
      const updated = Date.parse(entry.updatedAt);
      const accessed = entry.accessedAt ? Date.parse(entry.accessedAt) : Number.NaN;
      const opened = accessed > updated;
      const at = opened ? entry.accessedAt! : entry.updatedAt;
      if (!Number.isFinite(Date.parse(at))) continue;
      const activity: RecentActivity = opened ? "opened" : entry.createdAt === entry.updatedAt ? "added" : "updated";
      const ref = { collection, id: item.id };
      items.push({
        id: refKey(ref),
        ref,
        title: describeItem(state, collection, item).title,
        section: info.label,
        at,
        activity,
        href: hrefForItem(ref),
        icon: info.icon,
        tint: info.tint,
      });
    }
  }
  return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, limit);
}
