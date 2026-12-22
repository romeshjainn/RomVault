import { decryptJson, encryptJson } from "@/lib/crypto/aead";
import type { Envelope } from "@/lib/crypto/types";
import { itemAad } from "@/lib/crypto/aad";
import type { SyncEngine } from "@/lib/sync/engine";
import type { LocalChange, RemoteChangeBatch, RemoteRow, SyncConflict, SyncStatus, VaultCollection } from "@/lib/sync/types";
import { formatDate, localDateIso } from "@/lib/format";
import { addLinks, hasLink, LINKABLE_COLLECTIONS, readLinks, refKey, removeLink, stripLinksFromState } from "@/lib/relations";
import type {
  BankAccount,
  Contact,
  Credential,
  CreditCard,
  Debt,
  DebitCard,
  DocumentFile,
  Holding,
  ItemRef,
  NoteItem,
  Preferences,
  Profile,
  Reminder,
  Share,
  Transaction,
  ShareLink,
  Vehicle,
  VaultDocument,
} from "@/lib/types";
import { OWNER_NAME } from "@/lib/personal/owner";
import { checkPassword, placeholderFor, sealedFieldsOf } from "@/lib/vault/sealed-fields";

export type Collections = {
  contacts: Contact[];
  documents: VaultDocument[];
  shares: Share[];
  vehicles: Vehicle[];
  bankAccounts: BankAccount[];
  debitCards: DebitCard[];
  creditCards: CreditCard[];
  credentials: Credential[];
  notes: NoteItem[];
  holdings: Holding[];
  reminders: Reminder[];
  transactions: Transaction[];
  debts: Debt[];
};

export type CollectionKey = keyof Collections;
export type ItemOf<K extends CollectionKey> = Collections[K][number];

export type VaultState = Collections & { profile: Profile; preferences: Preferences };

export type NewShare = Pick<ShareLink, "expiresAt" | "allowDownload" | "recipient"> & {
  documentIds: string[];
  password?: string | null;
  maxViews?: number | null;
};

export type ItemMeta = { createdAt: string; updatedAt: string; accessedAt?: string };

export type VaultAccount = { userId: string; createdAt?: string | null };

export type CommitSave = { [K in CollectionKey]: { key: K; item: ItemOf<K> } }[CollectionKey];

export type VaultStorePhase = "loading" | "ready" | "error";

export type ConflictNotice = Pick<SyncConflict, "id" | "collection" | "winner"> & { preserved: boolean };

export type VaultStoreSnapshot = {
  phase: VaultStorePhase;
  state: VaultState;
  meta: Readonly<Record<string, ItemMeta>>;
  sync: SyncStatus;
  account: VaultAccount;
  undecryptable: number;
  localError: string | null;
  conflicts: number;
  recentConflicts: readonly ConflictNotice[];
  sessionEnded: boolean;
};

export type StoreEngine = Pick<SyncEngine, "start" | "stop" | "loadLocal" | "enqueue" | "enqueueAll" | "syncNow" | "status" | "subscribe" | "onRemoteChanges">;

export type CreatedShare = { id: string; url: string; expiresAt: string; allowDownload: boolean; maxViews: number | null };

export type VaultStoreServices = {
  createShareLink: (input: {
    documents: VaultDocument[];
    expiresAt: Date;
    allowDownload: boolean;
    maxViews: number | null;
    password: string | null;
  }) => Promise<CreatedShare>;
  revokeShareLink: (id: string) => Promise<void>;
  deleteAttachment: (attachmentId: string) => Promise<void>;
  pendingDeletes?: PendingAttachmentDeletes;
};

export type PendingAttachmentDeletes = {
  read: () => Promise<string[]>;
  write: (ids: string[]) => Promise<void>;
};

export type VaultStoreOptions = {
  userId: string;
  vaultKey: CryptoKey;
  engine: StoreEngine;
  services: VaultStoreServices;
  account?: Omit<VaultAccount, "userId">;
  now?: () => Date;
  finalizeDelayMs?: number;
  accessThrottleMs?: number;
  onError?: (message: string) => void;
};

export type VaultStore = {
  getSnapshot(): VaultStoreSnapshot;
  subscribe(listener: () => void): () => void;
  hydrate(): Promise<void>;
  retry(): Promise<void>;
  save<K extends CollectionKey>(key: K, item: ItemOf<K>): void;
  /** Shows every save at once and stores them together: all or none. A failed write undoes them and reports through onError. */
  commit(saves: readonly CommitSave[]): boolean;
  /** Like commit, but resolves once stored. False means nothing was kept; the caller tells the user. */
  commitSaved(saves: readonly CommitSave[]): Promise<boolean>;
  reveal<K extends CollectionKey>(key: K, id: string): Promise<ItemOf<K> | null>;
  remove(key: CollectionKey, id: string): () => void;
  discardAttachments(ids: string[]): Promise<number>;
  markAccessed(key: CollectionKey, id: string): void;
  link(owner: ItemRef, refs: ItemRef[]): number;
  unlink(a: ItemRef, b: ItemRef): () => void;
  updateProfile(patch: Partial<Profile>): void;
  setPreference<P extends keyof Preferences>(key: P, value: Preferences[P]): void;
  createShare(input: NewShare): Promise<Share>;
  revokeShare(id: string): Promise<void>;
  eraseAll(): Promise<void>;
  setAccount(account: Omit<VaultAccount, "userId">): void;
  flush(): Promise<void>;
  remoteApplied(): Promise<void>;
  endSession(): void;
  dispose(): Promise<void>;
};

export const COLLECTION_KEYS = [
  "contacts",
  "documents",
  "shares",
  "vehicles",
  "bankAccounts",
  "debitCards",
  "creditCards",
  "credentials",
  "notes",
  "holdings",
  "reminders",
  "transactions",
  "debts",
] as const satisfies readonly CollectionKey[];

export const PROFILE_ID = "profile";
export const PREFERENCES_ID = "preferences";
const KEPT_ON_ERASE = new Set<VaultCollection>(["contacts", "profile", "preferences"]);
const DEFAULT_PREFERENCES: Preferences = { maskByDefault: true };
const PAYLOAD_VERSION = 1;
export const REJECTED_CHANGE_CODES = new Set<string>(["invalid_item", "collection_mismatch", "quota_exceeded"]);
const WRITE_FAILED = "A change couldn't be saved on this device, so it was undone. Try again.";
export const UNDO_EXPIRED = "Too late to undo. The deleted item's files and share links were already removed.";
const DELETE_RETRY_INTERVAL_MS = 60_000;
const MAX_RECENT_CONFLICTS = 20;

type Payload = { v: typeof PAYLOAD_VERSION; data: Record<string, unknown>; createdAt: string; accessedAt?: string };

type StoredRecord = { collection: VaultCollection; data: Record<string, unknown>; meta: ItemMeta };

function isCollectionKey(value: string): value is CollectionKey {
  return (COLLECTION_KEYS as readonly string[]).includes(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parsePayload(value: unknown, row: RemoteRow): Payload | null {
  if (!isPlainObject(value) || value.v !== PAYLOAD_VERSION || !isPlainObject(value.data)) return null;
  if (typeof value.createdAt !== "string") return null;
  if (value.accessedAt !== undefined && typeof value.accessedAt !== "string") return null;
  if (isCollectionKey(row.collection) && value.data.id !== row.id) return null;
  if (row.collection === "profile" && row.id !== PROFILE_ID) return null;
  if (row.collection === "preferences" && row.id !== PREFERENCES_ID) return null;
  return value as Payload;
}

export function vaultIdFor(userId: string) {
  const hex = userId.replace(/[^0-9a-f]/gi, "").toUpperCase();
  return `VLT-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

function memberSince(createdAt?: string | null) {
  if (!createdAt) return "";
  const date = new Date(createdAt);
  return Number.isNaN(date.getTime()) ? "" : formatDate(localDateIso(date));
}

export function attachmentIdsOf(files: DocumentFile[]): string[] {
  const ids: string[] = [];
  for (const file of files) {
    const nested = (file as DocumentFile & { attachment?: { id?: unknown } }).attachment;
    if (nested && typeof nested.id === "string") ids.push(nested.id);
    else if (file.wrappedKey && file.sha256) ids.push(file.id);
  }
  return ids;
}

function attachmentsOfRecord(record: StoredRecord): string[] {
  if (record.collection === "documents") return attachmentIdsOf((record.data as unknown as VaultDocument).files ?? []);
  if (record.collection === "vehicles")
    return attachmentIdsOf(((record.data as unknown as Vehicle).documents ?? []).map((doc) => doc.file).filter(Boolean));
  if (record.collection === "reminders") return attachmentIdsOf((record.data as unknown as Reminder).files ?? []);
  if (record.collection === "profile") return attachmentIdsOf([(record.data as Partial<Profile>).avatar].filter((file) => file !== undefined));
  return [];
}

function withoutItem(state: VaultState, key: CollectionKey, id: string): VaultState {
  const next: VaultState = { ...state, [key]: (state[key] as { id: string }[]).filter((item) => item.id !== id) };

  if (key === "documents") {
    next.shares = state.shares.filter((share) => !share.documentIds.includes(id));
  }

  if (key === "bankAccounts") {
    next.debitCards = state.debitCards.filter((card) => card.accountId !== id);
    next.creditCards = state.creditCards.map((card) =>
      card.autopayAccountId === id ? { ...card, autopayAccountId: undefined, autopay: false } : card
    );
  }

  if (key === "contacts") {
    next.credentials = state.credentials.map((c) =>
      c.contactId === id ||
      c.recoveryContactId === id ||
      c.twoFactorContactId === id ||
      c.recoveryContactIds?.includes(id) ||
      c.emailContactIds?.includes(id) ||
      c.phoneContactId === id
        ? {
            ...c,
            contactId: c.contactId === id ? undefined : c.contactId,
            emailContactIds: c.emailContactIds?.filter((contactId) => contactId !== id),
            phoneContactId: c.phoneContactId === id ? null : c.phoneContactId,
            recoveryContactId: c.recoveryContactId === id ? undefined : c.recoveryContactId,
            recoveryContactIds: c.recoveryContactIds?.filter((contactId) => contactId !== id),
            twoFactorContactId: c.twoFactorContactId === id ? undefined : c.twoFactorContactId,
          }
        : c
    );
    next.bankAccounts = state.bankAccounts.map((a) =>
      a.mobileId === id || a.emailId === id
        ? { ...a, mobileId: a.mobileId === id ? undefined : a.mobileId, emailId: a.emailId === id ? undefined : a.emailId }
        : a
    );
  }

  const removedRefs = new Set<string>();
  for (const collection of LINKABLE_COLLECTIONS) {
    if (next[collection] === state[collection]) continue;
    const kept = new Set((next[collection] as { id: string }[]).map((item) => item.id));
    for (const item of state[collection] as { id: string }[]) if (!kept.has(item.id)) removedRefs.add(refKey({ collection, id: item.id }));
  }

  return stripLinksFromState(next, removedRefs);
}

function withLinkList(data: Record<string, unknown>, links: ItemRef[]): Record<string, unknown> {
  const next = { ...data };
  if (links.length) next.links = links;
  else delete next.links;
  return next;
}

function emptyCollections(): Collections {
  return {
    contacts: [],
    documents: [],
    shares: [],
    vehicles: [],
    bankAccounts: [],
    debitCards: [],
    creditCards: [],
    credentials: [],
    notes: [],
    holdings: [],
    reminders: [],
    transactions: [],
    debts: [],
  };
}

export function emptyVaultState(userId: string, account?: Omit<VaultAccount, "userId">): VaultState {
  return { ...emptyCollections(), profile: buildProfile(userId, account, undefined), preferences: { ...DEFAULT_PREFERENCES } };
}

function buildProfile(userId: string, account: Omit<VaultAccount, "userId"> | undefined, stored: Record<string, unknown> | undefined): Profile {
  const base: Profile = {
    name: "",
    emailId: "",
    phoneId: "",
    dateOfBirth: "",
    city: "",
    country: "",
    vaultId: "",
    memberSince: "",
  };
  return {
    ...base,
    ...(stored as Partial<Profile> | undefined),
    name: typeof stored?.name === "string" && stored.name.trim() ? stored.name : OWNER_NAME,
    vaultId: vaultIdFor(userId),
    memberSince: memberSince(account?.createdAt),
  };
}

const IDLE_STATUS: SyncStatus = { state: "idle", pending: 0, failed: 0, offlineReady: false };

export function createVaultStore(options: VaultStoreOptions): VaultStore {
  const { userId, vaultKey, engine, services } = options;
  const now = options.now ?? (() => new Date());
  const finalizeDelayMs = options.finalizeDelayMs ?? 10_000;
  const accessThrottleMs = options.accessThrottleMs ?? 60_000;

  let records = new Map<string, StoredRecord>();
  const placeholders = new Map<string, Record<string, unknown>>();
  const envelopes = new Map<string, { collection: VaultCollection; envelope: Envelope }>();
  let undecryptable = new Set<string>();
  const inflight = new Map<string, number>();
  const latestWrite = new Map<string, number>();
  let writeCounter = 0;
  let conflictCount = 0;
  let recentConflicts: readonly ConflictNotice[] = [];
  let sessionEnded = false;
  const listeners = new Set<() => void>();
  const finalizers = new Set<{ timer: ReturnType<typeof setTimeout> | null; run: () => Promise<void>; started: boolean }>();
  const pendingDeletes = new Set<string>();
  let pendingLoaded: Promise<void> | null = null;
  let retryingDeletes: Promise<void> | null = null;
  let lastDeleteRetry = Number.NEGATIVE_INFINITY;
  let account: VaultAccount = { userId, ...options.account };
  let phase: VaultStorePhase = "loading";
  let localError: string | null = null;
  let sync: SyncStatus = engine.status ?? IDLE_STATUS;
  let writes: Promise<void> = Promise.resolve();
  let applying: Promise<void> = Promise.resolve();
  let disposed = false;
  let started = false;
  let hydrating: Promise<void> | null = null;
  let disposing: Promise<void> | null = null;
  let closing = false;
  const unsubscribers: (() => void)[] = [];

  let derivedCollections: Collections = emptyCollections();
  let dirty = new Set<VaultCollection>(COLLECTION_KEYS);
  dirty.add("profile");
  dirty.add("preferences");
  let derivedProfile: Profile = buildProfile(userId, account, undefined);
  let derivedPreferences: Preferences = { ...DEFAULT_PREFERENCES };
  let derivedState: VaultStoreSnapshot["state"] = { ...derivedCollections, profile: derivedProfile, preferences: derivedPreferences };
  let derivedMeta: VaultStoreSnapshot["meta"] = {};
  let snapshot: VaultStoreSnapshot = buildSnapshot();

  function sortedCollection(key: CollectionKey) {
    const list: { data: Record<string, unknown>; meta: ItemMeta; id: string }[] = [];
    for (const [id, record] of records) if (record.collection === key) list.push({ data: record.data, meta: record.meta, id });
    list.sort((a, b) => (a.meta.createdAt === b.meta.createdAt ? a.id.localeCompare(b.id) : b.meta.createdAt.localeCompare(a.meta.createdAt)));
    return list.map((entry) => entry.data);
  }

  function buildSnapshot(): VaultStoreSnapshot {
    if (dirty.size) {
      const next = { ...derivedCollections };
      for (const key of COLLECTION_KEYS) if (dirty.has(key)) (next as Record<CollectionKey, unknown>)[key] = sortedCollection(key);
      derivedCollections = next;
      if (dirty.has("profile")) derivedProfile = buildProfile(userId, account, records.get(PROFILE_ID)?.data);
      if (dirty.has("preferences"))
        derivedPreferences = { ...DEFAULT_PREFERENCES, ...(records.get(PREFERENCES_ID)?.data as Partial<Preferences> | undefined) };
      derivedState = { ...derivedCollections, profile: derivedProfile, preferences: derivedPreferences };
      const meta: Record<string, ItemMeta> = {};
      for (const [id, record] of records) meta[id] = record.meta;
      derivedMeta = meta;
      dirty = new Set();
    }
    return {
      phase,
      state: derivedState,
      meta: derivedMeta,
      sync,
      account,
      undecryptable: undecryptable.size,
      localError,
      conflicts: conflictCount,
      recentConflicts,
      sessionEnded,
    };
  }

  function emit() {
    if (disposed) return;
    snapshot = buildSnapshot();
    for (const listener of listeners) listener();
  }

  function reportError(message: string) {
    localError = message;
    emit();
    options.onError?.(message);
  }

  function sealView(collection: VaultCollection, id: string, data: Record<string, unknown>) {
    const fields = sealedFieldsOf(collection);
    const view: Record<string, unknown> = { ...data };
    if (!fields.length) return { view, secrets: {} as Record<string, string> };
    delete view.passwordCheck;
    const known = placeholders.get(id);
    const shown: Record<string, unknown> = {};
    const secrets: Record<string, string> = {};
    for (const field of fields) {
      const value = data[field];
      if (typeof value !== "string") continue;
      if (known && value === known[field]) {
        view[field] = value;
        shown[field] = value;
        if (field === "password" && known.passwordCheck) view.passwordCheck = known.passwordCheck;
        continue;
      }
      secrets[field] = value;
      view[field] = shown[field] = placeholderFor(field, value);
      if (field === "password" && value) view.passwordCheck = checkPassword(value);
    }
    if (view.passwordCheck) shown.passwordCheck = view.passwordCheck;
    placeholders.set(id, shown);
    return { view, secrets };
  }

  async function storedData(id: string): Promise<Record<string, unknown> | null> {
    const stored = envelopes.get(id);
    if (!stored) return null;
    const value = await decryptJson<Payload>(vaultKey, stored.envelope, itemAad(userId, stored.collection, id));
    return isPlainObject(value?.data) ? value.data : null;
  }

  async function unsealData(collection: VaultCollection, id: string, view: Record<string, unknown>, secrets: Record<string, string>) {
    const data: Record<string, unknown> = { ...view };
    delete data.passwordCheck;
    const kept = sealedFieldsOf(collection).filter((field) => typeof view[field] === "string" && !(field in secrets));
    const previous = kept.some((field) => view[field]) ? await storedData(id) : null;
    for (const field of kept) {
      if (!view[field]) continue;
      const value = previous?.[field];
      if (typeof value !== "string") throw new Error("sealed value unavailable");
      data[field] = value;
    }
    return Object.assign(data, secrets);
  }

  async function decryptRow(row: RemoteRow): Promise<StoredRecord | null> {
    if (!row.envelope) return null;
    const value = await decryptJson<unknown>(vaultKey, row.envelope, itemAad(userId, row.collection, row.id));
    const payload = parsePayload(value, row);
    if (!payload) throw new Error("invalid payload");
    placeholders.delete(row.id);
    return {
      collection: row.collection,
      data: sealView(row.collection, row.id, payload.data).view,
      meta: {
        createdAt: payload.createdAt,
        updatedAt: row.client_updated_at ?? row.updated_at,
        ...(payload.accessedAt ? { accessedAt: payload.accessedAt } : {}),
      },
    };
  }

  function applyRows(rows: RemoteRow[]) {
    const run = applying.then(async () => {
      let changed = false;
      for (const row of rows) {
        if (disposed || sessionEnded) return;
        if (inflight.has(row.id)) continue;
        const previous = records.get(row.id);
        if (row.deleted || !row.envelope) {
          if (previous) {
            records.delete(row.id);
            dirty.add(previous.collection);
            changed = true;
          }
          if (undecryptable.delete(row.id)) changed = true;
          continue;
        }
        try {
          const record = await decryptRow(row);
          if (sessionEnded) return;
          if (!record || inflight.has(row.id)) continue;
          if (previous && previous.collection !== record.collection) dirty.add(previous.collection);
          records.set(row.id, record);
          envelopes.set(row.id, { collection: row.collection, envelope: row.envelope });
          dirty.add(record.collection);
          undecryptable.delete(row.id);
          changed = true;
        } catch {
          if (!undecryptable.has(row.id)) {
            undecryptable.add(row.id);
            changed = true;
          }
        }
      }
      if (changed) emit();
    });
    applying = run.catch(() => undefined);
    return run;
  }

  function onRemote(batch: RemoteChangeBatch) {
    const visible = batch.conflicts.filter((conflict) => !conflict.minor);
    if (visible.length) {
      conflictCount += visible.length;
      recentConflicts = [
        ...visible.map(({ id, collection, winner, preserved }) => ({
          id,
          collection,
          winner,
          preserved: winner === "local" || preserved === true,
        })),
        ...recentConflicts,
      ].slice(0, MAX_RECENT_CONFLICTS);
      if (!batch.rows.length) emit();
    }
    void applyRows(batch.rows).then(() => {
      if (visible.length && batch.rows.length) emit();
    });
  }

  type PersistOptions = { touch?: boolean; createdAt?: string };
  type PersistEntry = { collection: VaultCollection; id: string; data: Record<string, unknown> | null; options?: PersistOptions };

  function stage({ collection, id, data, options = {} }: PersistEntry) {
    const at = now().toISOString();
    const previous = records.get(id);
    const hadUndecryptable = undecryptable.has(id);
    let clientUpdatedAt = at;
    let secrets: Record<string, string> = {};
    if (data === null) {
      if (!previous) return null;
      records.delete(id);
    } else {
      const meta: ItemMeta = options.touch
        ? { createdAt: previous?.meta.createdAt ?? at, updatedAt: previous?.meta.updatedAt ?? at, accessedAt: at }
        : { createdAt: options.createdAt ?? previous?.meta.createdAt ?? at, updatedAt: at, ...(previous?.meta.accessedAt ? { accessedAt: previous.meta.accessedAt } : {}) };
      if (options.touch) clientUpdatedAt = meta.updatedAt;
      const sealed = sealView(collection, id, data);
      secrets = sealed.secrets;
      records.set(id, { collection, data: sealed.view, meta });
    }
    if (previous && previous.collection !== collection) dirty.add(previous.collection);
    dirty.add(collection);
    undecryptable.delete(id);
    inflight.set(id, (inflight.get(id) ?? 0) + 1);
    const token = ++writeCounter;
    latestWrite.set(id, token);
    const record = records.get(id);
    const attachmentIds = record ? attachmentsOfRecord(record) : [];

    return {
      async change(): Promise<LocalChange> {
        const payload: Payload | null = record
          ? {
              v: PAYLOAD_VERSION,
              data: await unsealData(collection, id, record.data, secrets),
              createdAt: record.meta.createdAt,
              ...(record.meta.accessedAt ? { accessedAt: record.meta.accessedAt } : {}),
            }
          : null;
        const envelope = payload ? await encryptJson(vaultKey, payload, itemAad(userId, collection, id)) : null;
        return {
          id,
          collection,
          envelope,
          deleted: payload === null,
          clientUpdatedAt,
          ...(options.touch ? { touch: true } : {}),
          ...(attachmentIds.length ? { attachmentIds } : {}),
        };
      },
      undo() {
        if (latestWrite.get(id) !== token || disposed) return;
        const current = records.get(id);
        if (previous) records.set(id, previous);
        else records.delete(id);
        if (current) dirty.add(current.collection);
        if (previous) dirty.add(previous.collection);
        if (hadUndecryptable) undecryptable.add(id);
      },
      settle() {
        if (latestWrite.get(id) === token) latestWrite.delete(id);
        const count = (inflight.get(id) ?? 1) - 1;
        if (count <= 0) inflight.delete(id);
        else inflight.set(id, count);
      },
    };
  }

  function persistAll(entries: readonly PersistEntry[], quiet = false): Promise<boolean> {
    if (disposed || closing || sessionEnded) return Promise.resolve(false);
    const staged = entries.map(stage).filter((entry) => entry !== null);
    if (!staged.length) return Promise.resolve(true);
    emit();
    const saved = writes.then(async () => {
      try {
        const changes: LocalChange[] = [];
        for (const entry of staged) changes.push(await entry.change());
        if (changes.length === 1) await engine.enqueue(changes[0]);
        else await engine.enqueueAll(changes);
        for (const { id, collection, envelope } of changes) if (envelope) envelopes.set(id, { collection, envelope });
        if (localError === WRITE_FAILED) {
          localError = null;
          emit();
        }
        return true;
      } catch {
        for (const entry of staged) entry.undo();
        if (quiet) emit();
        else reportError(WRITE_FAILED);
        return false;
      } finally {
        for (const entry of staged) entry.settle();
      }
    });
    writes = saved.then(
      () => undefined,
      () => undefined
    );
    return saved;
  }

  function persist(collection: VaultCollection, id: string, data: Record<string, unknown> | null, options?: PersistOptions) {
    void persistAll([{ collection, id, data, options }]);
  }

  function commitEntries(saves: readonly CommitSave[]): PersistEntry[] | null {
    if (!saves.length || disposed || closing || sessionEnded) return null;
    const valid = saves.every(({ key, item }) => COLLECTION_KEYS.includes(key) && typeof item.id === "string" && item.id !== "");
    if (!valid) return null;
    const byItem = new Map(saves.map(({ key, item }) => [item.id, { collection: key, id: item.id, data: item as unknown as Record<string, unknown> }]));
    return [...byItem.values()];
  }

  function currentState(): VaultState {
    return snapshot.state;
  }

  function scheduleFinalizer(run: () => Promise<void>, delay: number) {
    const entry = { timer: null as ReturnType<typeof setTimeout> | null, run, started: false };
    const execute = async () => {
      entry.started = true;
      finalizers.delete(entry);
      await run().catch(() => undefined);
    };
    if (delay <= 0) {
      finalizers.add(entry);
      void execute();
    } else {
      entry.timer = setTimeout(() => void execute(), delay);
      finalizers.add(entry);
    }
    return () => {
      if (entry.started) return false;
      if (entry.timer) clearTimeout(entry.timer);
      finalizers.delete(entry);
      return true;
    };
  }

  function referencedAttachmentIds() {
    const ids = new Set<string>();
    for (const record of records.values()) for (const id of attachmentsOfRecord(record)) ids.add(id);
    return ids;
  }

  function loadPendingDeletes() {
    pendingLoaded ??= (services.pendingDeletes?.read() ?? Promise.resolve([]))
      .then((ids) => {
        for (const id of ids) if (typeof id === "string" && id) pendingDeletes.add(id);
      })
      .catch(() => undefined);
    return pendingLoaded;
  }

  async function deleteAttachments(ids: string[]): Promise<number> {
    await loadPendingDeletes();
    const referenced = referencedAttachmentIds();
    const targets = [...new Set(ids)].filter((id) => {
      if (!referenced.has(id)) return true;
      pendingDeletes.delete(id);
      return false;
    });
    const results = await Promise.allSettled(targets.map((id) => services.deleteAttachment(id)));
    let failed = 0;
    results.forEach((result, index) => {
      if (result.status === "rejected") {
        failed++;
        pendingDeletes.add(targets[index]);
      } else {
        pendingDeletes.delete(targets[index]);
      }
    });
    await services.pendingDeletes?.write([...pendingDeletes]).catch(() => undefined);
    return failed;
  }

  function retryPendingDeletes() {
    if (retryingDeletes || disposed || closing || sessionEnded || phase !== "ready" || undecryptable.size > 0) return;
    if (now().getTime() - lastDeleteRetry < DELETE_RETRY_INTERVAL_MS) return;
    retryingDeletes = (async () => {
      await loadPendingDeletes();
      if (!pendingDeletes.size || disposed || closing || sessionEnded) return;
      lastDeleteRetry = now().getTime();
      await deleteAttachments([...pendingDeletes]);
    })()
      .catch(() => undefined)
      .finally(() => {
        retryingDeletes = null;
      });
  }

  function cleanupFor(removed: StoredRecord[]) {
    const attachmentIds = removed.flatMap(attachmentsOfRecord);
    const nowMs = now().getTime();
    const shareIds = removed
      .filter((record) => record.collection === "shares")
      .map((record) => record.data as unknown as Share)
      .filter((share) => share.status === "active" && Date.parse(share.link.expiresAt) > nowMs)
      .map((share) => share.id);
    if (!attachmentIds.length && !shareIds.length) return null;
    return async () => {
      await Promise.allSettled([...shareIds.map((id) => services.revokeShareLink(id)), deleteAttachments(attachmentIds)]);
    };
  }

  async function hydrateOnce() {
    try {
      const rows = await engine.loadLocal();
      await applyRows(rows);
      if (disposed) return;
      if (engine.status.offlineReady || engine.status.localReady) {
        phase = "ready";
        emit();
      }
      const offlineReady = engine.status.offlineReady;
      if (!started) {
        started = true;
        engine.start();
      }
      if (offlineReady) return;
      const status = await engine.syncNow();
      await applying;
      if (disposed) return;
      const synced = status.state === "idle" || (status.errorCode !== undefined && REJECTED_CHANGE_CODES.has(status.errorCode));
      if (synced || status.offlineReady || status.localReady) phase = "ready";
      else if (phase !== "ready") phase = "error";
      emit();
      if (status.state === "idle") retryPendingDeletes();
    } catch {
      if (disposed) return;
      if (phase !== "ready") phase = "error";
      emit();
    }
  }

  const store: VaultStore = {
    getSnapshot: () => snapshot,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    hydrate() {
      if (!hydrating) {
        unsubscribers.push(engine.onRemoteChanges(onRemote));
        unsubscribers.push(
          engine.subscribe((status) => {
            sync = status;
            emit();
            if (status.state === "idle") void applying.then(retryPendingDeletes);
          })
        );
        hydrating = hydrateOnce();
      }
      return hydrating;
    },

    async retry() {
      if (sessionEnded) return;
      if (!hydrating) return store.hydrate();
      if (phase === "error") {
        phase = "loading";
        emit();
        hydrating = hydrateOnce();
        return hydrating;
      }
      await engine.syncNow();
    },

    async reveal(key, id) {
      await writes.catch(() => undefined);
      const record = records.get(id);
      if (!record || record.collection !== key) return null;
      const data = await unsealData(key, id, record.data, {});
      return data as unknown as ItemOf<typeof key>;
    },

    save(key, item) {
      const data = item as unknown as Record<string, unknown>;
      if (typeof data.id !== "string" || !data.id) return;
      persist(key, data.id, data);
    },

    commit(saves) {
      const entries = commitEntries(saves);
      if (!entries) return false;
      void persistAll(entries);
      return true;
    },

    async commitSaved(saves) {
      const entries = commitEntries(saves);
      return entries !== null && persistAll(entries, true);
    },

    remove(key, id) {
      const before = currentState();
      const after = withoutItem(before, key, id);
      const removed: { collection: CollectionKey; id: string; record: StoredRecord }[] = [];
      const changed: { collection: CollectionKey; before: Record<string, unknown>; after: Record<string, unknown> }[] = [];

      for (const collection of COLLECTION_KEYS) {
        if (before[collection] === after[collection]) continue;
        const kept = new Map((after[collection] as { id: string }[]).map((item) => [item.id, item]));
        for (const item of before[collection] as { id: string }[]) {
          const next = kept.get(item.id);
          const record = records.get(item.id);
          if (!record) continue;
          if (!next) removed.push({ collection, id: item.id, record });
          else if (next !== item) changed.push({ collection, before: item as unknown as Record<string, unknown>, after: next as unknown as Record<string, unknown> });
        }
      }

      for (const entry of changed) persist(entry.collection, entry.after.id as string, entry.after);
      for (const entry of removed) persist(entry.collection, entry.id, null);

      const cleanup = cleanupFor(removed.map((entry) => entry.record));
      const cancel = cleanup ? scheduleFinalizer(cleanup, finalizeDelayMs) : null;
      let undone = false;

      return () => {
        if (undone || disposed) return;
        if (cancel && !cancel()) {
          options.onError?.(UNDO_EXPIRED);
          return;
        }
        undone = true;
        for (const entry of removed) persist(entry.collection, entry.id, entry.record.data, { createdAt: entry.record.meta.createdAt });
        for (const entry of changed) persist(entry.collection, entry.before.id as string, entry.before);
      };
    },

    discardAttachments(ids) {
      if (disposed || closing || sessionEnded) return Promise.resolve(ids.length);
      return deleteAttachments(ids);
    },

    markAccessed(key, id) {
      const record = records.get(id);
      if (!record || record.collection !== key) return;
      const last = record.meta.accessedAt ? Date.parse(record.meta.accessedAt) : 0;
      if (now().getTime() - last < accessThrottleMs) return;
      persist(key, id, record.data, { touch: true });
    },

    link(owner, refs) {
      const record = records.get(owner.id);
      if (!record || record.collection !== owner.collection) return 0;
      const targets = refs.filter((ref) => {
        const target = records.get(ref.id);
        return target && target.collection === ref.collection && !hasLink(target.data.links, owner);
      });
      const current = readLinks(record.data.links);
      const next = addLinks(current, owner, targets);
      if (next.length === current.length) return 0;
      persist(owner.collection, owner.id, withLinkList(record.data, next));
      return next.length - current.length;
    },

    unlink(a, b) {
      const removed: [ItemRef, ItemRef][] = [];
      for (const [self, other] of [[a, b], [b, a]] as const) {
        const record = records.get(self.id);
        if (!record || record.collection !== self.collection || !hasLink(record.data.links, other)) continue;
        persist(self.collection, self.id, withLinkList(record.data, removeLink(record.data.links, other)));
        removed.push([self, other]);
      }
      let undone = false;
      return () => {
        if (undone || disposed) return;
        undone = true;
        for (const [self, other] of removed) {
          const record = records.get(self.id);
          if (!record || record.collection !== self.collection || records.get(other.id)?.collection !== other.collection) continue;
          if (hasLink(record.data.links, other)) continue;
          persist(self.collection, self.id, withLinkList(record.data, addLinks(record.data.links, self, [other])));
        }
      };
    },

    updateProfile(patch) {
      const stored = records.get(PROFILE_ID)?.data ?? {};
      const next: Record<string, unknown> = { ...stored, ...patch };
      delete next.vaultId;
      delete next.memberSince;
      delete next.verified;
      persist("profile", PROFILE_ID, next);
    },

    setPreference(key, value) {
      const stored = records.get(PREFERENCES_ID)?.data ?? {};
      persist("preferences", PREFERENCES_ID, { ...DEFAULT_PREFERENCES, ...stored, [key]: value });
    },

    async createShare(input) {
      const docs = input.documentIds
        .map((id) => currentState().documents.find((doc) => doc.id === id))
        .filter((doc): doc is VaultDocument => Boolean(doc));
      if (!docs.length) throw new Error("Choose at least one document to share.");
      const created = await services.createShareLink({
        documents: docs,
        expiresAt: new Date(input.expiresAt),
        allowDownload: input.allowDownload,
        maxViews: input.maxViews ?? null,
        password: input.password ? input.password : null,
      });
      const createdAt = now().toISOString();
      const share: Share = {
        id: created.id,
        link: {
          id: created.id,
          url: created.url,
          createdAt,
          expiresAt: created.expiresAt,
          allowDownload: created.allowDownload,
          views: 0,
          recipient: input.recipient || undefined,
        },
        documentIds: docs.map((doc) => doc.id),
        status: "active",
        activity: [{ id: `${created.id}-created`, linkId: created.id, action: "created", at: createdAt }],
      };
      persist("shares", share.id, share as unknown as Record<string, unknown>);
      return share;
    },

    async revokeShare(id) {
      await services.revokeShareLink(id);
      const record = records.get(id);
      if (!record || record.collection !== "shares") return;
      const share = record.data as unknown as Share;
      if (share.status !== "active") return;
      persist("shares", id, { ...share, status: "revoked", endedAt: now().toISOString() } as unknown as Record<string, unknown>);
    },

    async eraseAll() {
      const removed: StoredRecord[] = [];
      for (const [id, record] of [...records]) {
        if (KEPT_ON_ERASE.has(record.collection)) continue;
        removed.push(record);
        persist(record.collection, id, null);
      }
      const cleanup = cleanupFor(removed);
      await writes;
      if (cleanup) await cleanup();
    },

    setAccount(next) {
      account = { ...account, ...next, userId };
      dirty.add("profile");
      emit();
    },

    flush() {
      return writes;
    },

    remoteApplied() {
      return applying;
    },

    endSession() {
      if (disposed || sessionEnded) return;
      sessionEnded = true;
      for (const entry of [...finalizers]) if (entry.timer) clearTimeout(entry.timer);
      finalizers.clear();
      records = new Map();
      undecryptable = new Set();
      phase = "error";
      for (const key of COLLECTION_KEYS) dirty.add(key);
      dirty.add("profile");
      dirty.add("preferences");
      emit();
    },

    dispose() {
      disposing ??= disposeOnce();
      return disposing;
    },
  };

  async function disposeOnce() {
    closing = true;
    for (const unsubscribe of unsubscribers.splice(0)) unsubscribe();
    const pendingFinalizers = [...finalizers];
    finalizers.clear();
    for (const entry of pendingFinalizers) if (entry.timer) clearTimeout(entry.timer);
    records = new Map();
    undecryptable = new Set();
    phase = "loading";
    localError = null;
    for (const key of COLLECTION_KEYS) dirty.add(key);
    dirty.add("profile");
    dirty.add("preferences");
    emit();
    disposed = true;
    listeners.clear();
    await writes.catch(() => undefined);
    inflight.clear();
    await Promise.allSettled(pendingFinalizers.map((entry) => entry.run()));
    await engine.stop().catch(() => undefined);
  }

  return store;
}
