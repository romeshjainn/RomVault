import type { LucideIcon } from "lucide-react";
import type { CustomField, LinkableCollection } from "@/lib/types";
import type { VaultState } from "@/lib/vault-store";
import {
  LINKABLE_COLLECTIONS,
  buildRelationIndex,
  collectionMeta,
  describeItem,
  describeRef,
  hrefForItem,
  refKey,
  relatedOf,
  type LinkableItem,
} from "@/lib/relations";
import { bankNameOf } from "@/lib/banks";
import { hostOf } from "@/lib/credentials";
import { getDocumentType } from "@/lib/document-types";
import { lastFour } from "@/lib/format";
import { extraSearchItems, type ExtraCollection } from "@/components/layout/vault-search-extras";

export type SearchField = {
  text: string | undefined;
  weight: number;
  label?: string;
  snippet?: boolean;
  private?: boolean;
  compact?: boolean;
  amount?: number;
};

type Field = SearchField;

export type SearchCollection = LinkableCollection | ExtraCollection;

export type SearchResult = {
  key: string;
  title: string;
  subtitle: string;
  href: string;
  icon: LucideIcon;
  tint: string;
  match?: string;
  score: number;
};

export type SearchResultGroup = {
  collection: SearchCollection;
  heading: string;
  results: SearchResult[];
};

export type SearchOptions = { masked?: boolean; limitPerGroup?: number };
const SNIPPET_RADIUS = 28;

export function normalizeSearch(value: string) {
  return value.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function compactText(value: string) {
  return value.replace(/[\s\-./·]+/g, "");
}

export function searchTokens(query: string) {
  return normalizeSearch(query)
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

const PREFIXES: Record<string, readonly SearchCollection[]> = {
  card: ["debitCards", "creditCards"],
  doc: ["documents"],
  pw: ["credentials"],
};

export type SearchQuery = { tokens: string[]; tags: string[]; collections?: readonly SearchCollection[] };

export function parseSearch(query: string): SearchQuery {
  const trimmed = query.trim();
  const prefix = /^(card|doc|pw):/i.exec(trimmed);
  const words = searchTokens(prefix ? trimmed.slice(prefix[0].length) : trimmed);
  return {
    tokens: words.filter((word) => !word.startsWith("#")),
    tags: words.filter((word) => word.startsWith("#")).map((word) => word.slice(1)),
    ...(prefix ? { collections: PREFIXES[prefix[1].toLowerCase()] } : {}),
  };
}

export function isScopedSearch({ tags, collections }: SearchQuery) {
  return tags.length > 0 || collections !== undefined;
}

function matchesTags(item: { tags?: string[] }, wanted: string[]) {
  return wanted.every((tag) => item.tags?.some((own) => normalizeSearch(own).startsWith(tag)));
}

function customFieldEntries(fields: CustomField[] | undefined): Field[] {
  return (fields ?? []).flatMap((field) => [
    { text: field.label, weight: 2, label: field.label, snippet: true },
    { text: field.value, weight: 2, label: field.label || "Custom field", private: true, compact: true },
  ]);
}

function tagEntries(tags: string[] | undefined): Field[] {
  return (tags ?? []).map((tag) => ({ text: tag, weight: 5, label: "Tag", snippet: true }));
}

function fieldsFor(state: VaultState, collection: LinkableCollection, item: LinkableItem): Field[] {
  switch (collection) {
    case "documents": {
      const doc = item as VaultState["documents"][number];
      return [
        { text: getDocumentType(doc.type).label, weight: 6 },
        { text: doc.customTypeLabel, weight: 6 },
        { text: doc.set, weight: 5, label: "Set", snippet: true },
        { text: doc.holder, weight: 4, label: "Holder", snippet: true },
        { text: doc.issuer, weight: 4, label: "Issued by", snippet: true },
        { text: doc.number, weight: 5, label: "Document number", private: true, compact: true },
        ...Object.values(doc.values ?? {}).map((value) => ({ text: value, weight: 2, label: "Document details", private: true, compact: true })),
        ...tagEntries(doc.tags),
        ...customFieldEntries(doc.customFields),
      ];
    }
    case "vehicles": {
      const vehicle = item as VaultState["vehicles"][number];
      return [
        { text: vehicle.registrationNumber, weight: 8, compact: true },
        { text: `${vehicle.make} ${vehicle.model} ${vehicle.variant}`, weight: 6, label: "Model", snippet: true },
        { text: vehicle.fuel, weight: 2, label: "Fuel", snippet: true },
        { text: vehicle.colour, weight: 2, label: "Colour", snippet: true },
        { text: vehicle.insurance?.provider, weight: 4, label: "Insurer", snippet: true },
        { text: vehicle.insurance?.policyNumber, weight: 3, label: "Policy number", private: true, compact: true },
        { text: vehicle.registration?.chassisNumber, weight: 3, label: "Chassis number", private: true, compact: true },
        { text: vehicle.registration?.engineNumber, weight: 3, label: "Engine number", private: true, compact: true },
        { text: vehicle.ownership?.owner, weight: 3, label: "Owner", snippet: true },
        ...(vehicle.documents ?? []).map((file) => ({ text: file.title, weight: 3, label: "Vehicle document", snippet: true })),
        ...customFieldEntries(vehicle.customFields),
      ];
    }
    case "bankAccounts": {
      const account = item as VaultState["bankAccounts"][number];
      return [
        { text: bankNameOf(account.bank, account.bankName), weight: 7 },
        { text: account.type, weight: 3 },
        { text: account.holder, weight: 3, label: "Holder", snippet: true },
        { text: account.jointHolder, weight: 2, label: "Joint holder", snippet: true },
        { text: account.branch, weight: 3, label: "Branch", snippet: true },
        { text: account.ifsc, weight: 4, label: "IFSC", snippet: true },
        { text: lastFour(account.accountNumber), weight: 5 },
        { text: account.upiId, weight: 3, label: "UPI ID", private: true },
        { text: account.customerId, weight: 2, label: "Customer ID", private: true },
        ...customFieldEntries(account.customFields),
      ];
    }
    case "debitCards": {
      const card = item as VaultState["debitCards"][number];
      const account = state.bankAccounts.find((entry) => entry.id === card.accountId);
      return [
        { text: account ? bankNameOf(account.bank, account.bankName) : undefined, weight: 6 },
        { text: card.network, weight: 3 },
        { text: card.tier, weight: 2, label: "Variant", snippet: true },
        { text: lastFour(card.number), weight: 5 },
        ...customFieldEntries(card.customFields),
      ];
    }
    case "creditCards": {
      const card = item as VaultState["creditCards"][number];
      return [
        { text: bankNameOf(card.bank, card.bankName), weight: 6 },
        { text: card.holder, weight: 3, label: "Card holder", snippet: true },
        { text: card.network, weight: 3 },
        { text: card.tier, weight: 2, label: "Variant", snippet: true },
        { text: card.rewards, weight: 2, label: "Rewards", snippet: true },
        { text: lastFour(card.number), weight: 5 },
        { text: card.notes, weight: 1, label: "Notes", private: true },
        ...customFieldEntries(card.customFields),
      ];
    }
    case "credentials": {
      const credential = item as VaultState["credentials"][number];
      return [
        { text: hostOf(credential.url ?? ""), weight: 6, label: "Website", snippet: true },
        { text: credential.username, weight: 5, label: "Username", snippet: true },
        { text: credential.category, weight: 2 },
        { text: credential.notes, weight: 1, label: "Notes", private: true },
        ...customFieldEntries(credential.customFields),
      ];
    }
    case "contacts": {
      const contact = item as VaultState["contacts"][number];
      return [
        { text: contact.label, weight: 5 },
        { text: contact.kind === "phone" ? "mobile phone" : "email", weight: 1 },
        { text: contact.value, weight: 8, compact: contact.kind === "phone" },
        { text: contact.note, weight: 2, label: "Note", snippet: true },
      ];
    }
    case "notes": {
      const note = item as VaultState["notes"][number];
      return [
        { text: note.siteName, weight: 4, label: "Site", snippet: true },
        { text: note.url, weight: 3, label: "Link", snippet: true },
        { text: note.category, weight: 3, label: "Category", snippet: true },
        ...tagEntries(note.tags),
        { text: note.content, weight: 2, label: "Note", snippet: true, private: true },
        ...(note.checklist ?? []).map((entry) => ({ text: entry.text, weight: 2, label: "Checklist", snippet: true, private: true })),
      ];
    }
  }
}

function snippetOf(text: string, token: string) {
  const flat = text.replace(/\s+/g, " ").trim();
  const at = normalizeSearch(flat).indexOf(token);
  if (at < 0 || flat.length <= SNIPPET_RADIUS * 2) return flat;
  const start = Math.max(0, at - SNIPPET_RADIUS);
  const end = Math.min(flat.length, at + token.length + SNIPPET_RADIUS);
  return `${start > 0 ? "…" : ""}${flat.slice(start, end).trim()}${end < flat.length ? "…" : ""}`;
}

type Indexed = { field: Field; normalized: string; compacted: string };

function indexFields(fields: Field[]): Indexed[] {
  return fields
    .filter((field): field is Field & { text: string } => typeof field.text === "string" && field.text.trim().length > 0)
    .map((field) => {
      const normalized = normalizeSearch(field.text);
      return { field, normalized, compacted: field.compact ? compactText(normalized) : normalized };
    });
}

function fieldMatches(entry: Indexed, token: string) {
  if (entry.field.amount !== undefined) {
    const digits = token.replace(/[₹,]/g, "");
    return digits.length > 1 && String(entry.field.amount).startsWith(digits);
  }
  if (entry.normalized.includes(token)) return true;
  return Boolean(entry.field.compact) && compactText(token).length > 0 && entry.compacted.includes(compactText(token));
}

function describeMatch(entry: Indexed, token: string, masked: boolean) {
  const { field } = entry;
  if (!field.label) return undefined;
  if (!field.snippet || (field.private && masked)) return `Matches ${field.label.toLowerCase()}`;
  return `${field.label}: ${snippetOf(field.text ?? "", token)}`;
}

type Candidate = Omit<SearchResult, "match" | "score"> & { fields: SearchField[]; related?: SearchField[] };

function scoreCandidate({ fields, related = [], ...result }: Candidate, tokens: string[], masked: boolean): SearchResult | null {
  const primary = indexFields([
    { text: result.title, weight: 10 },
    { text: result.subtitle, weight: 4 },
  ]);
  const all = [...primary, ...indexFields(fields), ...indexFields(related)];

  let score = 0;
  let match: string | undefined;

  for (const token of tokens) {
    let best: Indexed | undefined;
    for (const entry of all) {
      if (fieldMatches(entry, token) && (!best || entry.field.weight > best.field.weight)) best = entry;
    }
    if (!best) return null;
    score += best.field.weight;
    if (!primary.includes(best)) match ??= describeMatch(best, token, masked);
  }

  if (tokens.length > 0) {
    const normalizedTitle = normalizeSearch(result.title);
    const phrase = tokens.join(" ");
    if (normalizedTitle === phrase) score += 20;
    else if (normalizedTitle.startsWith(phrase)) score += 12;
    else if (normalizedTitle.split(/\s+/).some((word) => word.startsWith(tokens[0]))) score += 4;
  }

  return { ...result, match, score };
}

export function searchVault(state: VaultState, query: string, { masked = false, limitPerGroup = 10 }: SearchOptions = {}): SearchResultGroup[] {
  const search = parseSearch(query);
  const { tokens, tags, collections } = search;
  if (tokens.length === 0 && !isScopedSearch(search)) return [];
  const relations = buildRelationIndex(state);
  const groups: SearchResultGroup[] = [];

  const addGroup = (collection: SearchCollection, heading: string, candidates: Candidate[]) => {
    const results = candidates.flatMap((candidate) => scoreCandidate(candidate, tokens, masked) ?? []);
    if (results.length === 0) return;
    results.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
    groups.push({ collection, heading, results: results.slice(0, limitPerGroup) });
  };

  for (const collection of LINKABLE_COLLECTIONS) {
    if (collections && !collections.includes(collection)) continue;
    const meta = collectionMeta[collection];
    const items = (state[collection] as LinkableItem[]).filter((item) => tags.length === 0 || matchesTags(item as { tags?: string[] }, tags));
    addGroup(
      collection,
      meta.label,
      items.map((item) => {
        const ref = { collection, id: item.id };
        return {
          key: refKey(ref),
          ...describeItem(state, collection, item),
          href: hrefForItem(ref),
          icon: meta.icon,
          tint: meta.tint,
          fields: fieldsFor(state, collection, item),
          related: relatedOf(relations, ref).flatMap((relation) => {
            const described = describeRef(state, relation.ref);
            return described ? [{ text: described.title, weight: 1, label: "Related to", snippet: true }] : [];
          }),
        };
      })
    );
  }

  if (!isScopedSearch(search)) {
    for (const { collection, heading, items } of extraSearchItems(state)) addGroup(collection, heading, items);
  }

  return groups.sort((a, b) => b.results[0].score - a.results[0].score);
}

export function countResults(groups: SearchResultGroup[]) {
  return groups.reduce((sum, group) => sum + group.results.length, 0);
}
