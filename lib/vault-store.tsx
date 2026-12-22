"use client";

import { createContext, use, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import type { ItemRef, Preferences, Profile, Share, Transaction } from "@/lib/types";
import { nowIso, newId } from "@/lib/format";
import { byId } from "@/lib/selectors";
import { isNativeAndroid } from "@/lib/sms/native";
import { isMoneyCollection, planMoneySave, withPending, withPendingItem, type BalanceEdit, type MoneyItem } from "@/lib/transactions/balance";
import { createPendingQueue, type PendingQueue, type PendingStorage } from "@/lib/transactions/pending-store";
import { syncPendingTransactions, type PendingSyncResult } from "@/lib/transactions/sync-pending";
import { createClient } from "@/lib/supabase/client";
import { createSyncEngine, type SyncEngine } from "@/lib/sync/engine";
import { getOfflineEnabled, subscribeOfflineEnabled } from "@/lib/sync/offline-flag";
import { createEncryptedPersister } from "@/lib/query/persist";
import { createQueryCache, type QueryCache } from "@/lib/query/query-cache";
import { QueryCacheProvider } from "@/lib/query/use-query";
import { recentKeyringLoad } from "@/lib/vault/keyring-signal";
import { clearCachedKeyring } from "@/lib/vault/keyring-cache";
import { notifySessionEnded } from "@/lib/auth/session-signal";
import { useVaultSession } from "@/lib/vault/session-provider";
import { resetPrivacyMask } from "@/lib/privacy-mask";
import { resetShownAmounts } from "@/lib/show-amounts";
import { PersonalDetailsContext } from "@/lib/personal/context";
import { buildPersonalDetails } from "@/lib/personal/details";
import { createShareLink, revokeShareLink, ShareRequestError } from "@/lib/sharing/client";
import { deleteAttachment, storeEncryptedAttachment } from "@/lib/files/attachments";
import { attachmentCacheFromSyncEngine, uploadQueueFromSyncEngine } from "@/lib/files/cache";
import { createShareAttachmentFetcher } from "@/components/shared/share-attachments";
import {
  createVaultStore,
  emptyVaultState,
  REJECTED_CHANGE_CODES,
  type CollectionKey,
  type CommitSave,
  type ItemMeta,
  type ItemOf,
  type NewShare,
  type StoreEngine,
  type VaultAccount,
  type VaultState,
  type VaultStore,
  type VaultStoreServices,
  type VaultStoreSnapshot,
} from "@/lib/vault-store-core";

export type { CollectionKey, Collections, CommitSave, ConflictNotice, ItemMeta, ItemOf, NewShare, VaultAccount, VaultState } from "@/lib/vault-store-core";

type VaultActions = {
  save: <K extends CollectionKey>(key: K, item: ItemOf<K>, edit?: BalanceEdit) => void;
  commit: (saves: readonly CommitSave[]) => boolean;
  commitSaved: (saves: readonly CommitSave[]) => Promise<boolean>;
  settlePending: () => Promise<boolean>;
  reveal: <K extends CollectionKey>(key: K, id: string) => Promise<ItemOf<K> | null>;
  remove: <K extends CollectionKey>(key: K, id: string) => () => void;
  discardAttachments: (ids: string[]) => Promise<number>;
  createShare: (input: NewShare) => Promise<Share>;
  revokeShare: (linkId: string) => Promise<void>;
  updateProfile: (patch: Partial<Profile>) => void;
  setPreference: <P extends keyof Preferences>(key: P, value: Preferences[P]) => void;
  eraseAll: () => Promise<void>;
  flush: () => Promise<VaultState | null>;
  markAccessed: (key: CollectionKey, id: string) => void;
  link: (owner: ItemRef, refs: ItemRef[]) => number;
  unlink: (a: ItemRef, b: ItemRef) => () => void;
};

type VaultContextValue = VaultState & { actions: VaultActions };

export type VaultSync = {
  phase: VaultStoreSnapshot["phase"];
  status: VaultStoreSnapshot["sync"];
  undecryptable: number;
  localError: string | null;
  conflicts: number;
  recentConflicts: VaultStoreSnapshot["recentConflicts"];
  sessionEnded: boolean;
  syncNow: () => Promise<void>;
  retry: () => Promise<void>;
  engine: SyncEngine | null;
  userId: string;
};

export type VaultProviderDeps = {
  userId: string;
  getVaultKey: () => CryptoKey;
  createEngine: () => StoreEngine;
  createServices: (engine: StoreEngine) => VaultStoreServices;
  loadAccount?: (apply: (account: Omit<VaultAccount, "userId">) => void) => () => void;
  native?: boolean;
  pendingStorage?: PendingStorage;
};

type PendingReplay = (options?: { freshOnly?: boolean }) => Promise<PendingSyncResult>;

type Mounted = { store: VaultStore; engine: StoreEngine; queries: QueryCache; pending: PendingQueue | null; replay: PendingReplay | null };

const OFFLINE_SYNC = "You're offline. Connect to the internet and try again.";
const REPLAY_NOT_SAVED = "Transaction records couldn't be saved. Try again.";

function withSaves(state: VaultState, saves: Iterable<CommitSave>): VaultState {
  const next = { ...state };
  for (const { key, item } of saves) {
    const list = next[key] as { id: string }[];
    (next as Record<CollectionKey, { id: string }[]>)[key] = byId(list, item.id) ? list.map((entry) => (entry.id === item.id ? item : entry)) : [...list, item];
  }
  return next;
}

function createPendingReplay(store: VaultStore, engine: SyncEngine | null, queue: PendingQueue): PendingReplay {
  let running: Promise<PendingSyncResult> | null = null;

  const run = async (freshOnly: boolean) => {
    const held = new Map<string, CommitSave>();
    const reach = async () => {
      if (engine) {
        const status = await engine.syncNow();
        if (status.state === "offline") throw new Error(OFFLINE_SYNC);
        if (freshOnly && status.errorCode && !REJECTED_CHANGE_CODES.has(status.errorCode)) throw new Error(status.error);
      }
      await store.remoteApplied();
      if (store.getSnapshot().phase !== "ready") throw new Error(REPLAY_NOT_SAVED);
    };
    return syncPendingTransactions({
      queue,
      pull: reach,
      state: () => withSaves(store.getSnapshot().state, held.values()),
      save: (collection, item) => void held.set(item.id, { key: collection, item } as CommitSave),
      saveLog: (entry) => void held.set(entry.id, { key: "transactions", item: entry }),
      flush: async () => {
        // One write for every replayed balance and its record, so a failed try can't leave one without the other.
        if (held.size && !(await store.commitSaved([...held.values()]))) throw new Error(REPLAY_NOT_SAVED);
        await store.flush();
      },
      push: () => reach().catch(() => undefined),
    });
  };

  return ({ freshOnly = false } = {}) => {
    running ??= run(freshOnly).finally(() => {
      running = null;
    });
    return running;
  };
}

function createSlot() {
  let current: Mounted | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set(next: Mounted | null) {
      current = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

function isSyncEngine(engine: StoreEngine | undefined): engine is SyncEngine {
  return Boolean(engine && "setOfflineEnabled" in engine && "cacheAttachment" in engine);
}

const VaultContext = createContext<VaultContextValue | null>(null);
type VaultInternal = {
  snapshot: VaultStoreSnapshot;
  store: VaultStore | null;
  engine: SyncEngine | null;
  pending: PendingQueue | null;
  replay: PendingReplay | null;
  pendingEntries: readonly Transaction[];
};

const VaultSnapshotContext = createContext<VaultInternal | null>(null);
const nullSnapshot = () => null;
const noPending: readonly Transaction[] = [];
const noPendingSnapshot = () => noPending;

function loadingSnapshot(userId: string): VaultStoreSnapshot {
  return {
    phase: "loading",
    state: emptyVaultState(userId),
    meta: {},
    sync: { state: "idle", pending: 0, failed: 0, offlineReady: false },
    account: { userId },
    undecryptable: 0,
    localError: null,
    conflicts: 0,
    recentConflicts: [],
    sessionEnded: false,
  };
}

const noopSubscribe = () => () => {};

function useDefaultDeps(): VaultProviderDeps {
  const session = useVaultSession();
  const userId = session.userId ?? "";
  const { getVaultKey } = session;
  return useMemo(() => {
    const supabase = createClient();
    return {
      userId,
      getVaultKey,
      native: isNativeAndroid(),
      createEngine: () =>
        createSyncEngine({
          userId,
          supabase,
          offlineEnabled: getOfflineEnabled(),
          persistMirror: true,
          recentKeyring: (since) => recentKeyringLoad(userId, since),
          uploadQueued: (upload) => storeEncryptedAttachment({ ...upload, userId, supabase }),
        }),
      createServices: (engine) => ({
        createShareLink: ({ documents, expiresAt, allowDownload, maxViews, password }) =>
          createShareLink({
            supabase,
            userId,
            documents,
            fetchAttachment: createShareAttachmentFetcher({ supabase, userId, vaultKey: getVaultKey() }),
            expiresAt,
            allowDownload,
            maxViews,
            password,
          }),
        revokeShareLink: async (id) => {
          try {
            await revokeShareLink(id);
          } catch (error) {
            if (!(error instanceof ShareRequestError && error.code === "not_found")) throw error;
          }
        },
        deleteAttachment: (attachmentId) =>
          deleteAttachment({
            supabase,
            userId,
            attachmentId,
            cache: isSyncEngine(engine) ? attachmentCacheFromSyncEngine(engine) : null,
            queue: isSyncEngine(engine) ? uploadQueueFromSyncEngine(engine) : null,
          }),
        pendingDeletes: isSyncEngine(engine)
          ? { read: () => engine.pendingAttachmentDeletes(), write: (ids) => engine.setPendingAttachmentDeletes(ids) }
          : undefined,
      }),
      loadAccount: (apply) => {
        let active = true;
        const fromUser = (user: { created_at?: string } | null | undefined) => {
          if (!active || !user) return;
          apply({ createdAt: user.created_at ?? null });
        };
        supabase.auth
          .getSession()
          .then(({ data }) => fromUser(data.session?.user))
          .catch(() => undefined);
        const { data } = supabase.auth.onAuthStateChange((_event, authSession) => fromUser(authSession?.user));
        return () => {
          active = false;
          data.subscription.unsubscribe();
        };
      },
    };
  }, [userId, getVaultKey]);
}

export function VaultProvider({ children }: { children: React.ReactNode }) {
  const deps = useDefaultDeps();
  const { onLock } = useVaultSession();
  useEffect(() => onLock(resetShownAmounts), [onLock]);
  useEffect(() => onLock(resetPrivacyMask), [onLock]);
  return (
    <VaultStoreProvider deps={deps} onLock={onLock}>
      {children}
    </VaultStoreProvider>
  );
}

type VaultStoreProviderProps = {
  deps: VaultProviderDeps;
  children: React.ReactNode;
  onLock?: (listener: () => void) => () => void;
};

export function VaultStoreProvider({ deps, children, onLock }: VaultStoreProviderProps) {
  const [slot] = useState(createSlot);
  const mounted = useSyncExternalStore(slot.subscribe, slot.get, nullSnapshot);
  const store = mounted?.store ?? null;
  const pending = mounted?.pending ?? null;
  const replay = mounted?.replay ?? null;
  const fullEngine = isSyncEngine(mounted?.engine) ? mounted.engine : null;

  useEffect(() => {
    if (!deps.userId) return;
    let vaultKey: CryptoKey;
    try {
      vaultKey = deps.getVaultKey();
    } catch {
      return;
    }
    const engine = deps.createEngine();
    const created = createVaultStore({
      userId: deps.userId,
      vaultKey,
      engine,
      services: deps.createServices(engine),
      onError: (message) => toast.error(message),
    });
    const queries = createQueryCache({
      persister: isSyncEngine(engine) ? createEncryptedPersister({ storage: engine, userId: deps.userId, vaultKey }) : null,
    });
    const stopAccount = deps.loadAccount?.((account) => created.setAccount(account));
    const stopLock = onLock?.(() => {
      queries.dispose();
      void created.dispose();
    });
    const stopReset = isSyncEngine(engine)
      ? engine.onSecurityReset((reason) => {
          void queries.clear();
          if (reason !== "session_revoked") return;
          created.endSession();
          notifySessionEnded("ended");
        })
      : undefined;
    const stopOffline = isSyncEngine(engine)
      ? subscribeOfflineEnabled((enabled) => {
          if (engine.offlineEnabled === enabled) return;
          void engine.setOfflineEnabled(enabled).catch(() => undefined);
          if (!enabled) void clearCachedKeyring(deps.userId).catch(() => undefined);
        })
      : undefined;
    const pending = deps.native ? createPendingQueue({ userId: deps.userId, vaultKey, storage: deps.pendingStorage }) : null;
    void pending?.load().catch(() => toast.error("Pending transaction records couldn't be read on this device."));
    const replay = pending && createPendingReplay(created, isSyncEngine(engine) ? engine : null, pending);
    slot.set({ store: created, engine, queries, pending, replay });
    void created.hydrate();
    return () => {
      stopAccount?.();
      stopLock?.();
      stopOffline?.();
      stopReset?.();
      slot.set(null);
      queries.dispose();
      void created.dispose();
    };
  }, [deps, onLock, slot]);

  const fallback = useMemo(() => loadingSnapshot(deps.userId), [deps.userId]);
  const snapshot = useSyncExternalStore(
    store ? store.subscribe : noopSubscribe,
    store ? store.getSnapshot : () => fallback,
    () => fallback
  );

  const pendingEntries = useSyncExternalStore(pending ? pending.subscribe : noopSubscribe, pending ? pending.entries : noPendingSnapshot, noPendingSnapshot);

  const actions = useMemo<VaultActions>(() => {
    const locked = () => Promise.reject(new Error("Your vault is locked. Unlock it and try again."));
    const save = <K extends CollectionKey>(key: K, item: ItemOf<K>, edit?: BalanceEdit) => {
      if (!store) return;
      if (!isMoneyCollection(key)) return store.save(key, item);
      const base = byId(store.getSnapshot().state[key] as MoneyItem[], item.id);
      const shown = base && withPendingItem(key, base, pending?.entries() ?? noPending);
      const plan = planMoneySave({ collection: key, item: item as MoneyItem, base, shown, native: Boolean(pending), edit, id: newId("txn"), at: nowIso() });
      if (plan.save) store.save(key, plan.save as ItemOf<K>);
      if (!plan.entry) return;
      if (!pending) return store.save("transactions", plan.entry);
      void pending.add(plan.entry).catch(() => toast.error("That change couldn't be saved on this device. Try again."));
    };
    const pendingBlocks = (saves: readonly CommitSave[]) => {
      const queued = pending?.entries() ?? noPending;
      const blocked = queued.length > 0 && saves.some(({ key, item }) => isMoneyCollection(key) && queued.some((entry) => entry.target.collection === key && entry.target.id === item.id));
      if (blocked) toast.error("Sync this device's pending balance changes first, then try again.");
      return blocked;
    };
    const settlePending = async () => {
      if (!store) return false;
      if (!pending || !replay) return true;
      try {
        await pending.load();
        while (pending.entries().length) {
          if (store.getSnapshot().phase !== "ready") return false;
          await replay({ freshOnly: true });
        }
        return true;
      } catch {
        return false;
      }
    };
    return {
      save,
      commit: (saves) => store !== null && !pendingBlocks(saves) && store.commit(saves),
      commitSaved: async (saves) => store !== null && !pendingBlocks(saves) && store.commitSaved(saves),
      settlePending,
      reveal: (key, id) => (store ? store.reveal(key, id) : locked()),
      remove: (key, id) => store?.remove(key, id) ?? (() => undefined),
      discardAttachments: (ids) => (store ? store.discardAttachments(ids) : locked()),
      createShare: (input) => (store ? store.createShare(input) : locked()),
      revokeShare: (id) => (store ? store.revokeShare(id) : locked()),
      updateProfile: (patch) => store?.updateProfile(patch),
      setPreference: (key, value) => store?.setPreference(key, value),
      eraseAll: () => (store ? store.eraseAll() : locked()),
      flush: async () => {
        await store?.flush();
        return store?.getSnapshot().state ?? null;
      },
      markAccessed: (key, id) => store?.markAccessed(key, id),
      link: (owner, refs) => store?.link(owner, refs) ?? 0,
      unlink: (a, b) => store?.unlink(a, b) ?? (() => undefined),
    };
  }, [store, pending, replay]);

  const value = useMemo<VaultContextValue>(() => ({ ...withPending(snapshot.state, pendingEntries), actions }), [snapshot.state, pendingEntries, actions]);
  const { profile, contacts, documents } = snapshot.state;
  const personal = useMemo(() => buildPersonalDetails({ profile, contacts, documents }), [profile, contacts, documents]);
  const internal = useMemo(() => ({ snapshot, store, engine: fullEngine, pending, replay, pendingEntries }), [snapshot, store, fullEngine, pending, replay, pendingEntries]);

  return (
    <VaultSnapshotContext value={internal}>
      <VaultContext value={value}>
        <PersonalDetailsContext value={personal}>
          <QueryCacheProvider cache={mounted?.queries ?? null}>{children}</QueryCacheProvider>
        </PersonalDetailsContext>
      </VaultContext>
    </VaultSnapshotContext>
  );
}

export function useVault() {
  const value = use(VaultContext);
  if (!value) throw new Error("useVault must be used inside VaultProvider");
  return value;
}

function useVaultInternal() {
  const value = use(VaultSnapshotContext);
  if (!value) throw new Error("useVaultSync must be used inside VaultProvider");
  return value;
}

export function useVaultSync(): VaultSync {
  const { snapshot, store, engine } = useVaultInternal();
  return useMemo(
    () => ({
      phase: snapshot.phase,
      status: snapshot.sync,
      undecryptable: snapshot.undecryptable,
      localError: snapshot.localError,
      conflicts: snapshot.conflicts,
      recentConflicts: snapshot.recentConflicts,
      sessionEnded: snapshot.sessionEnded,
      syncNow: async () => {
        if (engine) await engine.syncNow();
        else if (store) await store.retry();
      },
      retry: async () => {
        await store?.retry();
      },
      engine,
      userId: snapshot.account.userId,
    }),
    [snapshot, store, engine]
  );
}

export function useOptionalSyncEngine(): SyncEngine | null {
  return use(VaultSnapshotContext)?.engine ?? null;
}

export function useItemMeta(): Readonly<Record<string, ItemMeta>> {
  return useVaultInternal().snapshot.meta;
}

export function useTrackAccess(key: CollectionKey, id: string | null | undefined, active = true) {
  const { actions } = useVault();
  const { phase } = useVaultInternal().snapshot;
  useEffect(() => {
    if (active && id && phase === "ready") actions.markAccessed(key, id);
  }, [actions, key, id, active, phase]);
}

export function useVaultBase() {
  const { snapshot, store } = useVaultInternal();
  return useMemo(
    () => ({
      state: snapshot.state,
      save: <K extends CollectionKey>(key: K, item: ItemOf<K>) => store?.save(key, item),
    }),
    [snapshot.state, store]
  );
}

export type PendingTransactions = {
  available: boolean;
  entries: readonly Transaction[];
  syncing: boolean;
  sync: () => Promise<PendingSyncResult>;
};

export function usePendingTransactions(): PendingTransactions {
  const { pending, replay, pendingEntries } = useVaultInternal();
  const [syncing, setSyncing] = useState(false);
  const running = useRef(false);
  return {
    available: Boolean(pending),
    entries: pendingEntries,
    syncing,
    sync: async () => {
      if (!replay || running.current) return { synced: 0, skipped: 0 };
      running.current = true;
      setSyncing(true);
      try {
        return await replay();
      } finally {
        running.current = false;
        setSyncing(false);
      }
    },
  };
}
