import { keyringAad } from "@/lib/crypto/aad";
import { isVaultCryptoError } from "@/lib/crypto/errors";
import { defaultKdfParams, deriveMasterKey } from "@/lib/crypto/kdf";
import {
  deriveRecoveryWrappingKey,
  generateRecoveryKey,
  generateVaultKey,
  parseRecoveryKey,
  unwrapKey,
  wrapKey,
} from "@/lib/crypto/keys";
import type { Envelope, KdfParams } from "@/lib/crypto/types";
import type { AttemptLimiter } from "./backoff";
import { BiometricError, type BiometricStore } from "./biometric-store";
import type { DeviceKey, DeviceKeyStore } from "./device-key-store";
import { VaultSessionError, isVaultSessionError } from "./errors";
import { parseKeyringRecord, type KeyringPatch, type KeyringRecord, type KeyringRepo } from "./keyring";
import type { KeyringCache } from "./keyring-cache";
import { masterPasswordIssue } from "./policy";
import { deriveVaultSubkey, splitVaultKey, type VaultKeyMaterial } from "./subkeys";

export type VaultStatus = "loading" | "needs-setup" | "locked" | "unlocked";
export type VaultLoadError = "offline" | "network" | "corrupt" | "signed_out";
export type KeyringSource = "server" | "cache";
export type LockReason =
  | "manual"
  | "idle"
  | "hidden"
  | "remote"
  | "signed_out"
  | "disposed"
  | "password_changed"
  | "key_changed";
export type LockNotice = "password_changed" | "password_changed_elsewhere" | "keys_changed_elsewhere" | "keys_changed_here";
export type KeyringCheck = "current" | "changed" | "signed_out" | "unavailable";
export type BiometricStatus = "unsupported" | "unavailable" | "off" | "on";
export type ChangePasswordStep = "verifying" | "encrypting" | "saving";
export type VaultSecurityEvent = "master_password_changed" | "recovery_used" | "recovery_key_regenerated";

export type VaultSessionState = {
  status: VaultStatus;
  userId: string | null;
  loadError: VaultLoadError | null;
  keyringSource: KeyringSource | null;
  hasRecoveryKey: boolean;
  unlockRetryAt: number | null;
  lockNotice: LockNotice | null;
};

export type ChangeMasterPasswordOptions = { onProgress?: (step: ChangePasswordStep) => void };

export type VaultSessionCore = {
  getState(): VaultSessionState;
  subscribe(listener: () => void): () => void;
  onLock(listener: (reason: LockReason) => void): () => void;
  load(): Promise<void>;
  verifyKeyring(): Promise<KeyringCheck>;
  getVaultKey(): CryptoKey;
  deriveSubkey(info: string, algorithm: AesKeyGenParams | HmacImportParams, usages: KeyUsage[]): Promise<CryptoKey>;
  setup(password: string): Promise<{ recoveryKey: string }>;
  unlock(password: string): Promise<void>;
  unlockWithRecovery(recoveryKey: string, newPassword: string): Promise<{ recoveryKey: string }>;
  changeMasterPassword(current: string, next: string, options?: ChangeMasterPasswordOptions): Promise<void>;
  regenerateRecoveryKey(password: string): Promise<{ recoveryKey: string }>;
  confirmVaultKey(password: string): Promise<CryptoKey>;
  saveDeviceKey(): Promise<void>;
  forgetDeviceKey(): Promise<void>;
  biometricStatus(): Promise<BiometricStatus>;
  enableBiometric(password: string): Promise<void>;
  disableBiometric(): Promise<void>;
  unlockWithBiometric(): Promise<void>;
  lock(reason?: LockReason): void;
  lockAndWipe(options?: { fromPeer?: boolean }): Promise<void>;
  handlePeerLock(reason: LockReason | null): void;
  dispose(): void;
};

export type VaultSessionCoreOptions = {
  userId: string;
  repo: KeyringRepo;
  limiter: AttemptLimiter;
  cache?: KeyringCache | null;
  deviceKeys?: DeviceKeyStore | null;
  biometric?: BiometricStore | null;
  wantsBiometric?: () => boolean;
  isStayUnlocked?: () => boolean;
  canRestoreDeviceKey?: () => boolean;
  isOfflineEnabled?: () => boolean;
  isOffline?: () => boolean;
  kdfParams?: () => KdfParams;
  recordEvent?: (kind: VaultSecurityEvent) => unknown;
};

const SAVED_KEYRING_WAIT_MS = 4_000;
const PROMPT_CHECK_WAIT_MS = 1_500;

function defaultIsOffline() {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function sameKdf(a: KdfParams, b: KdfParams) {
  return (
    a.alg === b.alg &&
    a.v === b.v &&
    a.memoryKiB === b.memoryKiB &&
    a.iterations === b.iterations &&
    a.parallelism === b.parallelism &&
    a.salt === b.salt
  );
}

function sameEnvelope(a: Envelope | null, b: Envelope | null) {
  if (a === null || b === null) return a === b;
  return a.iv === b.iv && a.ct === b.ct;
}

type KeyringChange = "password" | "keys" | null;

export function keyringChange(held: KeyringRecord, next: KeyringRecord): KeyringChange {
  if (!sameEnvelope(held.wrappedKey, next.wrappedKey) || held.kdf.salt !== next.kdf.salt) return "password";
  if (!sameEnvelope(held.wrappedKeyRecovery, next.wrappedKeyRecovery)) return "keys";
  const a = held.unlockEpoch ?? null;
  const b = next.unlockEpoch ?? null;
  if (a !== null && b !== null && a !== b) return "keys";
  return null;
}

function matchesPatch(record: KeyringRecord, patch: KeyringPatch) {
  if (patch.wrappedKey && !sameEnvelope(record.wrappedKey, patch.wrappedKey)) return false;
  if (patch.kdf && record.kdf.salt !== patch.kdf.salt) return false;
  if (patch.wrappedKeyRecovery !== undefined && !sameEnvelope(record.wrappedKeyRecovery, patch.wrappedKeyRecovery)) return false;
  return true;
}

export function createVaultSessionCore(options: VaultSessionCoreOptions): VaultSessionCore {
  const { userId, repo, limiter } = options;
  const cache = options.cache ?? null;
  const deviceKeys = options.deviceKeys ?? null;
  const biometric = options.biometric ?? null;
  const wantsBiometric = options.wantsBiometric ?? (() => true);
  const isStayUnlocked = options.isStayUnlocked ?? (() => false);
  const canRestoreDeviceKey = options.canRestoreDeviceKey ?? (() => true);
  const isOfflineEnabled = options.isOfflineEnabled ?? (() => false);
  const isOffline = options.isOffline ?? defaultIsOffline;
  const kdfParams = options.kdfParams ?? defaultKdfParams;
  const masterAad = keyringAad(userId, "master");
  const recoveryAad = keyringAad(userId, "recovery");

  let keyring: KeyringRecord | null = null;
  let keyringRevision = 0;
  let material: VaultKeyMaterial | null = null;
  let epoch = 0;
  let disposed = false;
  let loadToken = 0;
  let writing = 0;
  let verifying: Promise<KeyringCheck> | null = null;
  let biometricUnlock: Promise<void> | null = null;
  let state: VaultSessionState = {
    status: "loading",
    userId,
    loadError: null,
    keyringSource: null,
    hasRecoveryKey: false,
    unlockRetryAt: limiter.retryAt(),
    lockNotice: null,
  };
  const listeners = new Set<() => void>();
  const lockListeners = new Set<(reason: LockReason) => void>();

  function setState(patch: Partial<VaultSessionState>) {
    if (disposed) return;
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener();
  }

  function setKeyring(next: KeyringRecord, source: KeyringSource) {
    keyring = next;
    keyringRevision++;
    setState({ keyringSource: source, hasRecoveryKey: next.wrappedKeyRecovery !== null });
  }

  function logEvent(kind: VaultSecurityEvent) {
    try {
      void Promise.resolve(options.recordEvent?.(kind)).catch(() => undefined);
    } catch {}
  }

  async function syncCache(next: KeyringRecord | null) {
    if (!cache) return;
    try {
      if (next && isOfflineEnabled()) await cache.put(userId, next);
      else await cache.delete(userId);
    } catch {}
  }

  async function replaceCache(next: KeyringRecord) {
    if (!cache) return;
    try {
      await cache.delete(userId);
    } catch {}
    await syncCache(next);
  }

  async function readCache(): Promise<KeyringRecord | null> {
    if (!cache || !isOfflineEnabled()) return null;
    try {
      return await cache.get(userId);
    } catch {
      return null;
    }
  }

  async function sessionActive(): Promise<boolean | null> {
    if (!repo.isSessionActive) return null;
    try {
      return await repo.isSessionActive();
    } catch {
      return null;
    }
  }

  function assertSecureContext() {
    if (!globalThis.crypto?.subtle) throw new VaultSessionError("insecure_context");
  }

  function assertPassword(password: string) {
    if (typeof password !== "string" || masterPasswordIssue(password) !== null) {
      throw new VaultSessionError("weak_password");
    }
  }

  function assertAttemptAllowed() {
    const remaining = limiter.remainingMs();
    if (remaining > 0) {
      setState({ unlockRetryAt: limiter.retryAt() });
      throw new VaultSessionError("rate_limited", remaining);
    }
  }

  function failAttempt(code: "wrong_password" | "wrong_recovery_key"): never {
    const delay = limiter.recordFailure();
    setState({ unlockRetryAt: limiter.retryAt() });
    throw new VaultSessionError(code, delay);
  }

  function clearAttempts() {
    limiter.reset();
    setState({ unlockRetryAt: null });
  }

  function requireKeyring(): KeyringRecord {
    if (!keyring) throw new VaultSessionError("not_ready");
    return keyring;
  }

  function requireUnlocked() {
    if (state.status !== "unlocked" || !material) throw new VaultSessionError("locked");
  }

  async function masterKeyFor(password: string, record: KeyringRecord): Promise<CryptoKey> {
    try {
      return await deriveMasterKey(password, record.kdf);
    } catch (error) {
      if (isVaultCryptoError(error) && error.code === "invalid_kdf_params") throw new VaultSessionError("corrupt_keyring");
      throw new VaultSessionError("not_ready");
    }
  }

  async function unwrapWithPassword(password: string, record: KeyringRecord, derived?: Promise<CryptoKey>): Promise<CryptoKey> {
    const masterKey = await (derived ?? masterKeyFor(password, record));
    try {
      return await unwrapKey(record.wrappedKey, masterKey, masterAad, { extractable: true });
    } catch (error) {
      if (isVaultCryptoError(error) && error.code === "invalid_envelope") throw new VaultSessionError("corrupt_keyring");
      return failAttempt("wrong_password");
    }
  }

  async function wrapUnderPassword(vaultKey: CryptoKey, password: string) {
    const kdf = kdfParams();
    const masterKey = await deriveMasterKey(password, kdf);
    const wrappedKey = await wrapKey(vaultKey, masterKey, masterAad);
    const checkKey = await deriveMasterKey(password, kdf);
    try {
      await unwrapKey(wrappedKey, checkKey, masterAad);
    } catch {
      throw new VaultSessionError("server");
    }
    return { kdf, wrappedKey };
  }

  async function wrapUnderNewRecovery(vaultKey: CryptoKey): Promise<{ display: string; wrapped: Envelope }> {
    const recovery = generateRecoveryKey();
    try {
      const recoveryKey = await deriveRecoveryWrappingKey(recovery.bytes);
      const wrapped = await wrapKey(vaultKey, recoveryKey, recoveryAad);
      return { display: recovery.display, wrapped };
    } finally {
      recovery.bytes.fill(0);
    }
  }

  async function confirmCommitted(patch: KeyringPatch): Promise<KeyringRecord | null> {
    try {
      const current = await repo.load(userId);
      return current && matchesPatch(current, patch) ? current : null;
    } catch {
      return null;
    }
  }

  async function persist(patch: KeyringPatch): Promise<void> {
    const record = requireKeyring();
    if (state.keyringSource === "cache" && isOffline()) throw new VaultSessionError("offline");
    let next: KeyringRecord | null = null;
    let failure: unknown = null;
    writing++;
    try {
      next = await repo.update(userId, patch, record.updatedAt);
    } catch (error) {
      failure = error;
      if (isVaultSessionError(error) && error.code === "network" && !isOffline()) next = await confirmCommitted(patch);
    } finally {
      writing--;
    }
    if (!next) {
      if (isVaultSessionError(failure) && failure.code === "conflict") void verifyKeyring();
      if (isVaultSessionError(failure) && failure.code === "network" && isOffline()) throw new VaultSessionError("offline");
      throw failure;
    }
    setKeyring(next, "server");
    await replaceCache(next);
  }

  function noticeFor(change: Exclude<KeyringChange, null>): LockNotice {
    return change === "password" ? "password_changed_elsewhere" : "keys_changed_elsewhere";
  }

  async function adopt(next: KeyringRecord): Promise<boolean> {
    const held = keyring;
    const change = held ? keyringChange(held, next) : null;
    setKeyring(next, "server");
    if (!change) {
      await syncCache(next);
      return false;
    }
    if (!state.lockNotice || state.lockNotice === "keys_changed_here") setState({ lockNotice: noticeFor(change) });
    void clearStaleBiometric();
    if (material !== null || state.status === "unlocked") lock("key_changed");
    await replaceCache(next);
    return true;
  }

  async function wipe(reason: LockReason) {
    lock(reason);
    await clearBiometric();
    loadToken++;
    keyring = null;
    keyringRevision++;
    setState({ status: "loading", loadError: "signed_out", keyringSource: null, hasRecoveryKey: false, lockNotice: null });
    if (cache) {
      try {
        await cache.delete(userId);
      } catch {}
    }
  }

  async function loadKeyring(): Promise<KeyringRecord | null> {
    const loading = isOffline() ? null : repo.load(userId);
    loading?.catch(() => undefined);
    const cached = await readCache();
    if (!cached) return loading ?? repo.load(userId);
    if (!loading) throw new VaultSessionError("network");
    let timer: ReturnType<typeof setTimeout> | undefined;
    const slow = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new VaultSessionError("network")), SAVED_KEYRING_WAIT_MS);
    });
    return Promise.race([loading, slow]).finally(() => clearTimeout(timer));
  }

  async function freshKeyring(fallback: KeyringRecord): Promise<KeyringRecord> {
    if (isOffline()) return fallback;
    let next: KeyringRecord | null;
    try {
      next = await loadKeyring();
    } catch (error) {
      if (isVaultSessionError(error) && error.code === "corrupt_keyring") throw error;
      return keyring ?? fallback;
    }
    if (!next) {
      if ((await sessionActive()) === false) {
        await wipe("signed_out");
        throw new VaultSessionError("signed_out");
      }
      return keyring ?? fallback;
    }
    await adopt(next);
    return keyring ?? next;
  }

  async function saveDeviceKey() {
    if (!deviceKeys || !material || !keyring || !isStayUnlocked()) return;
    try {
      await deviceKeys.put(userId, { keyring, material });
    } catch {}
  }

  async function forgetDeviceKey() {
    try {
      await deviceKeys?.delete(userId);
    } catch {}
  }

  async function clearBiometric() {
    try {
      await biometric?.clear(userId);
    } catch {}
  }

  async function clearStaleBiometric() {
    try {
      const saved = await biometric?.readKeyring(userId);
      if (saved && keyring && !keyringChange(saved, keyring)) return;
    } catch {}
    await clearBiometric();
  }

  async function hasBiometric(): Promise<boolean> {
    if (!biometric || !wantsBiometric()) return false;
    try {
      return await biometric.isEnrolled(userId);
    } catch {
      return false;
    }
  }

  async function renewBiometric(vaultKey: CryptoKey): Promise<boolean> {
    if (!biometric) return false;
    let raw: Uint8Array | null = null;
    try {
      raw = new Uint8Array(await crypto.subtle.exportKey("raw", vaultKey));
      await biometric.enroll(userId, raw, requireKeyring());
      return true;
    } catch {
      await clearBiometric();
      return false;
    } finally {
      raw?.fill(0);
    }
  }

  async function restoreBiometricKeyring(token: number): Promise<boolean> {
    if (keyring || !biometric || !wantsBiometric()) return false;
    let saved: KeyringRecord | null;
    try {
      saved = await biometric.readKeyring(userId);
    } catch {
      return false;
    }
    if (!saved || stale(token) || keyring) return false;
    setKeyring(saved, "cache");
    setState({ status: "locked", loadError: null });
    if (!isOfflineEnabled()) void verifyKeyring();
    return true;
  }

  async function restore(record: KeyringRecord, token: number): Promise<boolean> {
    if (!deviceKeys) return false;
    if (!isStayUnlocked()) {
      void forgetDeviceKey();
      return false;
    }
    if (!canRestoreDeviceKey()) return false;
    const startEpoch = epoch;
    let saved: DeviceKey | null;
    try {
      saved = await deviceKeys.get(userId);
    } catch {
      return false;
    }
    if (!saved || stale(token) || startEpoch !== epoch || !isStayUnlocked()) return false;
    const change = keyringChange(saved.keyring, record);
    if (change) {
      void forgetDeviceKey();
      setState({ lockNotice: noticeFor(change) });
      return false;
    }
    material = saved.material;
    setState({ status: "unlocked", loadError: null, lockNotice: null });
    return true;
  }

  async function restoreSaved(token: number): Promise<boolean> {
    if (keyring || !deviceKeys || !isStayUnlocked() || !canRestoreDeviceKey()) return false;
    if (isOffline() && !isOfflineEnabled()) return false;
    const startEpoch = epoch;
    let saved: DeviceKey | null;
    try {
      saved = await deviceKeys.get(userId);
    } catch {
      return false;
    }
    if (!saved || stale(token) || startEpoch !== epoch || keyring || !isStayUnlocked()) return false;
    setKeyring(saved.keyring, "cache");
    material = saved.material;
    setState({ status: "unlocked", loadError: null, lockNotice: null });
    if (!isOfflineEnabled()) void verifyKeyring();
    return true;
  }

  async function open(extractableVaultKey: CryptoKey, startEpoch: number) {
    const next = await splitVaultKey(extractableVaultKey);
    if (disposed || startEpoch !== epoch) return;
    material = next;
    void saveDeviceKey();
    setState({ status: "unlocked", loadError: null, lockNotice: null });
  }

  function lock(reason: LockReason = "manual") {
    epoch++;
    if (reason !== "disposed") void forgetDeviceKey();
    if (reason === "signed_out") void clearBiometric();
    else if (reason === "password_changed" || reason === "key_changed") void clearStaleBiometric();
    const wasUnlocked = material !== null || state.status === "unlocked";
    material = null;
    if (!wasUnlocked) return;
    setState({ status: keyring ? "locked" : "loading" });
    for (const listener of [...lockListeners]) {
      try {
        listener(reason);
      } catch {}
    }
  }

  function stale(token: number) {
    return disposed || token !== loadToken || material !== null;
  }

  async function load() {
    const token = ++loadToken;
    if (state.status === "unlocked") return;
    setState({ loadError: null });
    if (await restoreSaved(token)) return;
    if (stale(token)) return;
    if (await restoreBiometricKeyring(token)) return;
    if (stale(token)) return;
    if (isOfflineEnabled()) {
      const saved = await readCache();
      if (stale(token)) return;
      if (saved) {
        setKeyring(saved, "cache");
        if (await restore(saved, token)) return;
        if (stale(token)) return;
        setState({ status: "locked" });
        return;
      }
    }
    try {
      const record = await loadKeyring();
      if (stale(token)) return;
      if (record) {
        await adopt(record);
        if (stale(token)) return;
        if (await restore(record, token)) return;
        if (stale(token)) return;
        setState({ status: "locked" });
        return;
      }
      if ((await sessionActive()) === false) {
        if (stale(token)) return;
        await wipe("signed_out");
        return;
      }
      if (stale(token)) return;
      keyring = null;
      keyringRevision++;
      void forgetDeviceKey();
      setState({ status: "needs-setup", keyringSource: "server", hasRecoveryKey: false });
      await syncCache(null);
    } catch (error) {
      if (stale(token)) return;
      if (isVaultSessionError(error) && error.code === "corrupt_keyring") {
        setState({ status: "loading", loadError: "corrupt" });
        return;
      }
      const cached = await readCache();
      if (stale(token)) return;
      if (cached) {
        setKeyring(cached, "cache");
        if (await restore(cached, token)) return;
        if (stale(token)) return;
        setState({ status: "locked" });
        return;
      }
      if (keyring) {
        setState({ status: "locked" });
        return;
      }
      setState({ status: "loading", loadError: isOffline() ? "offline" : "network" });
    }
  }

  async function runVerify(): Promise<KeyringCheck> {
    if (disposed || !keyring || writing > 0 || isOffline()) return "unavailable";
    const revision = keyringRevision;
    let next: KeyringRecord | null;
    try {
      next = await repo.load(userId);
    } catch {
      return "unavailable";
    }
    if (disposed || writing > 0 || revision !== keyringRevision) return "unavailable";
    if (!next) {
      const active = await sessionActive();
      if (disposed || revision !== keyringRevision) return "unavailable";
      if (active === false) {
        await wipe("signed_out");
        return "signed_out";
      }
      return "unavailable";
    }
    return (await adopt(next)) ? "changed" : "current";
  }

  function verifyKeyring(): Promise<KeyringCheck> {
    if (!verifying) {
      verifying = runVerify().finally(() => {
        verifying = null;
      });
    }
    return verifying;
  }

  async function checkBeforePrompt() {
    if (isOfflineEnabled() || isOffline()) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const slow = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, PROMPT_CHECK_WAIT_MS);
    });
    await Promise.race([verifyKeyring(), slow]).finally(() => clearTimeout(timer));
  }

  async function assertBiometricCurrent(store: BiometricStore, held: KeyringRecord) {
    const saved = await store.readKeyring(userId);
    const change = saved ? keyringChange(saved, held) : "password";
    if (!change) return;
    await clearBiometric();
    if (!state.lockNotice) setState({ lockNotice: noticeFor(change) });
    throw new BiometricError("keys_changed");
  }

  async function runBiometricUnlock(store: BiometricStore) {
    await checkBeforePrompt();
    if (disposed || state.status === "unlocked") return;
    const held = requireKeyring();
    const startEpoch = epoch;
    await assertBiometricCurrent(store, held);
    const raw = await store.unlock(userId);
    try {
      await assertBiometricCurrent(store, requireKeyring());
      const vaultKey = await crypto.subtle.importKey("raw", raw, { name: "AES-GCM", length: 256 }, true, [
        "encrypt",
        "decrypt",
        "wrapKey",
        "unwrapKey",
      ]);
      await open(vaultKey, startEpoch);
    } finally {
      raw.fill(0);
    }
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onLock(listener) {
      lockListeners.add(listener);
      return () => lockListeners.delete(listener);
    },

    load,
    verifyKeyring,

    getVaultKey() {
      requireUnlocked();
      return (material as VaultKeyMaterial).vaultKey;
    },

    async deriveSubkey(info, algorithm, usages) {
      requireUnlocked();
      return deriveVaultSubkey((material as VaultKeyMaterial).hkdfBase, info, algorithm, usages);
    },

    async setup(password) {
      assertSecureContext();
      if (state.status !== "needs-setup") throw new VaultSessionError(state.status === "loading" ? "not_ready" : "already_setup");
      if (isOffline()) throw new VaultSessionError("offline");
      assertPassword(password);
      const startEpoch = epoch;
      const vaultKey = await generateVaultKey();
      const { kdf, wrappedKey } = await wrapUnderPassword(vaultKey, password);
      const recovery = await wrapUnderNewRecovery(vaultKey);
      let created: KeyringRecord;
      try {
        created = await repo.create(userId, { kdf, wrappedKey, wrappedKeyRecovery: recovery.wrapped });
      } catch (error) {
        if (isVaultSessionError(error) && error.code === "already_setup") await load();
        throw error;
      }
      setKeyring(parseKeyringRecord(created), "server");
      setState({ status: "locked" });
      await syncCache(created);
      clearAttempts();
      await open(vaultKey, startEpoch);
      return { recoveryKey: recovery.display };
    },

    async unlock(password) {
      assertSecureContext();
      if (state.status === "unlocked") return;
      const held = requireKeyring();
      if (typeof password !== "string" || password.length === 0) throw new VaultSessionError("wrong_password");
      assertAttemptAllowed();
      const startEpoch = epoch;
      const early = masterKeyFor(password, held);
      early.catch(() => undefined);
      const record = state.keyringSource === "cache" && isOfflineEnabled() ? held : await freshKeyring(held);
      const vaultKey = await unwrapWithPassword(password, record, sameKdf(record.kdf, held.kdf) ? early : undefined);
      clearAttempts();
      await open(vaultKey, startEpoch);
    },

    async unlockWithRecovery(recoveryKey, newPassword) {
      assertSecureContext();
      const held = requireKeyring();
      assertPassword(newPassword);
      if (state.keyringSource === "cache" && isOffline()) throw new VaultSessionError("offline");
      let bytes: Uint8Array;
      try {
        bytes = parseRecoveryKey(recoveryKey);
      } catch {
        throw new VaultSessionError("invalid_recovery_key");
      }
      const startEpoch = epoch;
      let vaultKey: CryptoKey;
      try {
        assertAttemptAllowed();
        const record = await freshKeyring(held);
        if (!record.wrappedKeyRecovery) throw new VaultSessionError("no_recovery");
        const recoveryWrappingKey = await deriveRecoveryWrappingKey(bytes);
        try {
          vaultKey = await unwrapKey(record.wrappedKeyRecovery, recoveryWrappingKey, recoveryAad, { extractable: true });
        } catch {
          failAttempt("wrong_recovery_key");
        }
      } finally {
        bytes.fill(0);
      }
      const { kdf, wrappedKey } = await wrapUnderPassword(vaultKey, newPassword);
      const recovery = await wrapUnderNewRecovery(vaultKey);
      await persist({ kdf, wrappedKey, wrappedKeyRecovery: recovery.wrapped });
      logEvent("recovery_used");
      clearAttempts();
      await open(vaultKey, startEpoch);
      return { recoveryKey: recovery.display };
    },

    async changeMasterPassword(current, next, changeOptions) {
      requireUnlocked();
      const held = requireKeyring();
      assertPassword(next);
      if (current === next) throw new VaultSessionError("same_password");
      if (state.keyringSource === "cache" && isOffline()) throw new VaultSessionError("offline");
      assertAttemptAllowed();
      const progress = (step: ChangePasswordStep) => {
        try {
          changeOptions?.onProgress?.(step);
        } catch {}
      };
      progress("verifying");
      const vaultKey = await unwrapWithPassword(current, held);
      clearAttempts();
      progress("encrypting");
      const wrapped = await wrapUnderPassword(vaultKey, next);
      requireUnlocked();
      progress("saving");
      const renew = await hasBiometric();
      await persist(wrapped);
      logEvent("master_password_changed");
      if (renew) await renewBiometric(vaultKey);
      setState({ lockNotice: "password_changed" });
      lock("password_changed");
    },

    async regenerateRecoveryKey(password) {
      requireUnlocked();
      const held = requireKeyring();
      if (state.keyringSource === "cache" && isOffline()) throw new VaultSessionError("offline");
      assertAttemptAllowed();
      const vaultKey = await unwrapWithPassword(password, held);
      clearAttempts();
      const recovery = await wrapUnderNewRecovery(vaultKey);
      requireUnlocked();
      const renew = await hasBiometric();
      await persist({ wrappedKeyRecovery: recovery.wrapped });
      await forgetDeviceKey();
      await saveDeviceKey();
      logEvent("recovery_key_regenerated");
      if (renew) {
        void renewBiometric(vaultKey).then((kept) => {
          if (!kept) setState({ lockNotice: "keys_changed_here" });
        });
      }
      return { recoveryKey: recovery.display };
    },

    async confirmVaultKey(password) {
      requireUnlocked();
      const held = requireKeyring();
      assertAttemptAllowed();
      const vaultKey = await unwrapWithPassword(password, held);
      clearAttempts();
      return vaultKey;
    },

    saveDeviceKey,
    forgetDeviceKey,

    async biometricStatus() {
      if (!biometric) return "unsupported";
      if (!(await biometric.isAvailable())) return "unavailable";
      return (await biometric.isEnrolled(userId)) ? "on" : "off";
    },

    async enableBiometric(password) {
      assertSecureContext();
      if (!biometric) throw new BiometricError("unavailable");
      requireUnlocked();
      const held = requireKeyring();
      assertAttemptAllowed();
      const vaultKey = await unwrapWithPassword(password, held);
      clearAttempts();
      requireUnlocked();
      const raw = new Uint8Array(await crypto.subtle.exportKey("raw", vaultKey));
      try {
        await biometric.enroll(userId, raw, held);
      } finally {
        raw.fill(0);
      }
    },

    async disableBiometric() {
      await clearBiometric();
    },

    async unlockWithBiometric() {
      assertSecureContext();
      if (state.status === "unlocked") return;
      if (!biometric) throw new BiometricError("unavailable");
      biometricUnlock ??= runBiometricUnlock(biometric).finally(() => {
        biometricUnlock = null;
      });
      return biometricUnlock;
    },

    lock,

    lockAndWipe(wipeOptions) {
      return wipe(wipeOptions?.fromPeer ? "remote" : "signed_out");
    },

    handlePeerLock(reason) {
      if (reason === "signed_out") {
        void wipe("remote");
        return;
      }
      lock("remote");
      if (reason === "password_changed") {
        setState({ lockNotice: "password_changed" });
        void verifyKeyring();
      } else if (reason === "key_changed") {
        void verifyKeyring();
      }
    },

    dispose() {
      lock("disposed");
      disposed = true;
      keyring = null;
      listeners.clear();
      lockListeners.clear();
    },
  };
}
