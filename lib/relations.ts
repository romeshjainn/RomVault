import type { LucideIcon } from "lucide-react";
import type {
  BankAccount,
  Contact,
  Credential,
  CreditCard,
  DebitCard,
  ItemRef,
  LinkableCollection,
  NoteItem,
  Vehicle,
  VaultDocument,
} from "@/lib/types";
import { navItemByHref } from "@/lib/nav";
import { bankNameOf } from "@/lib/banks";
import { debitCardFace } from "@/lib/cards";
import { getDocumentType } from "@/lib/document-types";
import { endingOf, lastFour } from "@/lib/format";
import { hostOf, linkedEmailIdsOf, linkedPhoneIdOf, recoveryContactIdsOf } from "@/lib/credentials";

export type { ItemRef, LinkableCollection } from "@/lib/types";

export type LinkableItemMap = {
  documents: VaultDocument;
  vehicles: Vehicle;
  bankAccounts: BankAccount;
  debitCards: DebitCard;
  creditCards: CreditCard;
  credentials: Credential;
  contacts: Contact;
  notes: NoteItem;
};

export type LinkableItem = LinkableItemMap[LinkableCollection];

export type LinkableState = { [K in LinkableCollection]: LinkableItemMap[K][] };

export type Relation = {
  ref: ItemRef;
  linked: boolean;
  reasons: string[];
};

export type RelationIndex = {
  relations: ReadonlyMap<string, Relation[]>;
  items: ReadonlyMap<string, LinkableItem>;
};

export type RefDescription = { title: string; subtitle: string };

export type CollectionMeta = {
  label: string;
  singular: string;
  href: string;
  icon: LucideIcon;
  tint: string;
};

export const LINKABLE_COLLECTIONS = [
  "documents",
  "vehicles",
  "bankAccounts",
  "debitCards",
  "creditCards",
  "credentials",
  "contacts",
  "notes",
] as const satisfies readonly LinkableCollection[];

export const MAX_LINKS = 50;

const ROUTES: Record<LinkableCollection, { label: string; singular: string; href: string }> = {
  documents: { label: "Documents", singular: "document", href: "/documents" },
  vehicles: { label: "Vehicles", singular: "vehicle", href: "/vehicle" },
  bankAccounts: { label: "Bank accounts", singular: "bank account", href: "/bank-accounts" },
  debitCards: { label: "Debit cards", singular: "debit card", href: "/debit-cards" },
  creditCards: { label: "Credit cards", singular: "credit card", href: "/credit-cards" },
  credentials: { label: "Passwords", singular: "password", href: "/passwords" },
  contacts: { label: "Emails & mobile", singular: "email or mobile", href: "/emails-mobile" },
  notes: { label: "Notes", singular: "note", href: "/notes" },
};

export const collectionMeta: Record<LinkableCollection, CollectionMeta> = Object.fromEntries(
  LINKABLE_COLLECTIONS.map((collection) => {
    const route = ROUTES[collection];
    const nav = navItemByHref(route.href);
    return [collection, { ...route, icon: nav.icon, tint: nav.tint }];
  })
) as Record<LinkableCollection, CollectionMeta>;

const LINKABLE = new Set<string>(LINKABLE_COLLECTIONS);

export function isLinkableCollection(value: unknown): value is LinkableCollection {
  return typeof value === "string" && LINKABLE.has(value);
}

export function isItemRef(value: unknown): value is ItemRef {
  if (typeof value !== "object" || value === null) return false;
  const { collection, id } = value as Record<string, unknown>;
  return isLinkableCollection(collection) && typeof id === "string" && id.length > 0;
}

export type RelationOwner = ItemRef | { collection: "reminders"; id: string };

export function refKey(ref: RelationOwner) {
  return `${ref.collection}:${ref.id}`;
}

export function sameRef(a: ItemRef, b: ItemRef) {
  return a.collection === b.collection && a.id === b.id;
}

export function readLinks(value: unknown): ItemRef[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const links: ItemRef[] = [];
  for (const entry of value) {
    if (!isItemRef(entry)) continue;
    const key = refKey(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    links.push({ collection: entry.collection, id: entry.id });
  }
  return links;
}

export function hasLink(links: unknown, ref: ItemRef) {
  return readLinks(links).some((link) => sameRef(link, ref));
}

export function addLinks(links: unknown, self: RelationOwner, refs: ItemRef[]): ItemRef[] {
  const next = readLinks(links);
  const seen = new Set(next.map(refKey));
  seen.add(refKey(self));
  for (const ref of refs) {
    if (next.length >= MAX_LINKS) break;
    if (!isItemRef(ref)) continue;
    const key = refKey(ref);
    if (seen.has(key)) continue;
    seen.add(key);
    next.push({ collection: ref.collection, id: ref.id });
  }
  return next;
}

export function removeLink(links: unknown, ref: ItemRef): ItemRef[] {
  return readLinks(links).filter((link) => !sameRef(link, ref));
}

export function stripLinks(links: unknown, removed: ReadonlySet<string>): ItemRef[] | null {
  if (!Array.isArray(links) || links.length === 0) return null;
  const kept = readLinks(links).filter((link) => !removed.has(refKey(link)));
  return kept.length === links.length ? null : kept;
}

export function withLinks<T extends { links?: ItemRef[] }>(item: T, links: ItemRef[]): T {
  const next = { ...item };
  if (links.length) next.links = links;
  else delete next.links;
  return next;
}

export function stripLinksFromState<S extends LinkableState>(state: S, removed: ReadonlySet<string>): S {
  if (removed.size === 0) return state;
  let next = state;
  for (const collection of LINKABLE_COLLECTIONS) {
    const list = state[collection] as { links?: ItemRef[] }[];
    let changed = false;
    const mapped = list.map((item) => {
      const kept = stripLinks(item.links, removed);
      if (!kept) return item;
      changed = true;
      return withLinks(item, kept);
    });
    if (changed) next = { ...next, [collection]: mapped };
  }
  return next;
}

type ImplicitEdge = { from: ItemRef; to: ItemRef; fromReason: string; toReason: string };

function implicitEdges(state: LinkableState): ImplicitEdge[] {
  const edges: ImplicitEdge[] = [];
  const edge = (from: ItemRef, to: ItemRef, fromReason: string, toReason: string) => edges.push({ from, to, fromReason, toReason });

  for (const card of state.debitCards) {
    if (card.accountId)
      edge({ collection: "debitCards", id: card.id }, { collection: "bankAccounts", id: card.accountId }, "Linked account", "Card on this account");
  }
  for (const card of state.creditCards) {
    if (card.autopay && card.autopayAccountId)
      edge(
        { collection: "creditCards", id: card.id },
        { collection: "bankAccounts", id: card.autopayAccountId },
        "Autopay account",
        "Autopay from this account"
      );
  }
  for (const credential of state.credentials) {
    const self: ItemRef = { collection: "credentials", id: credential.id };
    if (credential.contactId) edge(self, { collection: "contacts", id: credential.contactId }, "Sign-in contact", "Signs in with this");
    for (const id of linkedEmailIdsOf(credential, state.contacts)) {
      if (id !== credential.contactId) edge(self, { collection: "contacts", id }, "Linked email", "Linked to this login");
    }
    const linkedPhone = linkedPhoneIdOf(credential, state.contacts);
    if (linkedPhone && linkedPhone !== credential.contactId) edge(self, { collection: "contacts", id: linkedPhone }, "Linked mobile", "Linked to this login");
    for (const id of recoveryContactIdsOf(credential)) {
      edge(self, { collection: "contacts", id }, "Recovery contact", "Uses this for recovery");
    }
    if (credential.twoFactor && credential.twoFactorMethod === "contact" && credential.twoFactorContactId) {
      const id = credential.twoFactorContactId;
      if (id !== credential.contactId && !recoveryContactIdsOf(credential).includes(id))
        edge(self, { collection: "contacts", id }, "Two-factor codes", "Gets two-factor codes");
    }
  }
  for (const account of state.bankAccounts) {
    const self: ItemRef = { collection: "bankAccounts", id: account.id };
    if (account.mobileId) edge(self, { collection: "contacts", id: account.mobileId }, "Registered mobile", "Registered on this account");
    if (account.emailId) edge(self, { collection: "contacts", id: account.emailId }, "Registered email", "Registered on this account");
  }
  return edges;
}

export function buildRelationIndex(state: LinkableState): RelationIndex {
  const items = new Map<string, LinkableItem>();
  for (const collection of LINKABLE_COLLECTIONS) {
    for (const item of state[collection] ?? []) {
      if (item && typeof item.id === "string") items.set(refKey({ collection, id: item.id }), item);
    }
  }

  const byOwner = new Map<string, Map<string, Relation>>();
  const connect = (from: ItemRef, to: ItemRef, link: { linked: boolean; reason?: string }) => {
    const fromKey = refKey(from);
    const toKey = refKey(to);
    if (fromKey === toKey || !items.has(fromKey) || !items.has(toKey)) return;
    let list = byOwner.get(fromKey);
    if (!list) byOwner.set(fromKey, (list = new Map()));
    let relation = list.get(toKey);
    if (!relation) list.set(toKey, (relation = { ref: to, linked: false, reasons: [] }));
    if (link.linked) relation.linked = true;
    if (link.reason && !relation.reasons.includes(link.reason)) relation.reasons.push(link.reason);
  };

  for (const collection of LINKABLE_COLLECTIONS) {
    for (const item of state[collection] ?? []) {
      if (!item || typeof item.id !== "string") continue;
      const self: ItemRef = { collection, id: item.id };
      for (const link of readLinks(item.links)) {
        connect(self, link, { linked: true });
        connect(link, self, { linked: true });
      }
    }
  }
  for (const edge of implicitEdges(state)) {
    connect(edge.from, edge.to, { linked: false, reason: edge.fromReason });
    connect(edge.to, edge.from, { linked: false, reason: edge.toReason });
  }

  const order = new Map<string, number>(LINKABLE_COLLECTIONS.map((collection, index) => [collection, index]));
  const relations = new Map<string, Relation[]>();
  for (const [key, list] of byOwner) {
    relations.set(
      key,
      [...list.values()].sort((a, b) => (order.get(a.ref.collection) ?? 0) - (order.get(b.ref.collection) ?? 0))
    );
  }
  return { relations, items };
}

export function relatedOf(index: RelationIndex, ref: ItemRef): Relation[] {
  return index.relations.get(refKey(ref)) ?? [];
}

export function resolveRef<K extends LinkableCollection>(
  state: LinkableState,
  ref: { collection: K; id: string }
): LinkableItemMap[K] | undefined {
  return (state[ref.collection] as LinkableItemMap[K][] | undefined)?.find((item) => item.id === ref.id);
}

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

export function describeItem(state: LinkableState, collection: LinkableCollection, item: LinkableItem): RefDescription {
  switch (collection) {
    case "documents": {
      const doc = item as VaultDocument;
      const type = doc.type === "custom" && doc.customTypeLabel ? doc.customTypeLabel : getDocumentType(doc.type).label;
      return { title: text(doc.title) || type, subtitle: type };
    }
    case "vehicles": {
      const vehicle = item as Vehicle;
      const name = text(vehicle.nickname) || `${text(vehicle.make)} ${text(vehicle.model)}`.trim();
      return { title: name || "Vehicle", subtitle: text(vehicle.registrationNumber) };
    }
    case "bankAccounts": {
      const account = item as BankAccount;
      const bank = bankNameOf(account.bank, account.bankName);
      return {
        title: `${text(account.nickname) || bank}${endingOf(text(account.accountNumber))}`,
        subtitle: account.type ? `${account.type} account` : "Bank account",
      };
    }
    case "debitCards": {
      const card = item as DebitCard;
      const account = state.bankAccounts.find((entry) => entry.id === card.accountId);
      const face = debitCardFace(card, account);
      return { title: text(card.nickname) || face.bankName, subtitle: `Debit card ·· ${lastFour(text(card.number))}` };
    }
    case "creditCards": {
      const card = item as CreditCard;
      return {
        title: text(card.nickname) || bankNameOf(card.bank, card.bankName),
        subtitle: `Credit card${endingOf(text(card.number))}`,
      };
    }
    case "credentials": {
      const credential = item as Credential;
      return {
        title: text(credential.name) || hostOf(text(credential.url)) || "Password",
        subtitle: text(credential.username) || hostOf(text(credential.url)),
      };
    }
    case "contacts": {
      const contact = item as Contact;
      return {
        title: text(contact.value),
        subtitle: text(contact.label) || (contact.kind === "phone" ? "Mobile" : "Email"),
      };
    }
    case "notes": {
      const note = item as NoteItem;
      return { title: text(note.title) || "Untitled note", subtitle: note.type === "link" ? text(note.siteName) || "Link" : "Note" };
    }
  }
}

export function describeRef(state: LinkableState, ref: ItemRef): RefDescription | null {
  const item = resolveRef(state, ref);
  return item ? describeItem(state, ref.collection, item) : null;
}

export function labelForRef(state: LinkableState, ref: ItemRef): string | null {
  return describeRef(state, ref)?.title ?? null;
}

export function subtitleForRef(state: LinkableState, ref: ItemRef): string {
  return describeRef(state, ref)?.subtitle ?? "";
}

export function iconFor(collection: LinkableCollection): LucideIcon {
  return collectionMeta[collection].icon;
}

export function tintFor(collection: LinkableCollection): string {
  return collectionMeta[collection].tint;
}

export function hrefForItem(ref: ItemRef): string {
  return `${collectionMeta[ref.collection].href}?id=${encodeURIComponent(ref.id)}`;
}

export type CollectionGroup<T extends { ref: ItemRef }> = { collection: LinkableCollection; label: string; items: T[] };

export function groupByCollection<T extends { ref: ItemRef }>(entries: T[]): CollectionGroup<T>[] {
  return LINKABLE_COLLECTIONS.map((collection) => ({
    collection,
    label: collectionMeta[collection].label,
    items: entries.filter((entry) => entry.ref.collection === collection),
  })).filter((group) => group.items.length > 0);
}
