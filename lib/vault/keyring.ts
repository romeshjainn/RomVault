import type { SupabaseClient } from "@supabase/supabase-js";
import { isEnvelope } from "@/lib/crypto/aead";
import { assertKdfParams } from "@/lib/crypto/kdf";
import type { Envelope, KdfParams } from "@/lib/crypto/types";
import type { Database } from "@/lib/supabase/database.types";
import { VaultSessionError } from "./errors";

export type KeyringRecord = {
  kdf: KdfParams;
  wrappedKey: Envelope;
  wrappedKeyRecovery: Envelope | null;
  keyVersion: number;
  updatedAt: string;
  unlockEpoch?: number | null;
};

export type NewKeyring = Pick<KeyringRecord, "kdf" | "wrappedKey" | "wrappedKeyRecovery">;
export type KeyringPatch = Partial<NewKeyring>;

export type KeyringRepo = {
  load(userId: string): Promise<KeyringRecord | null>;
  create(userId: string, keyring: NewKeyring): Promise<KeyringRecord>;
  update(userId: string, patch: KeyringPatch, expectedUpdatedAt: string): Promise<KeyringRecord>;
  isSessionActive?(): Promise<boolean>;
};

export function parseKeyringRecord(value: unknown): KeyringRecord {
  if (typeof value !== "object" || value === null) throw new VaultSessionError("corrupt_keyring");
  const record = value as Record<string, unknown>;
  try {
    assertKdfParams(record.kdf);
  } catch {
    throw new VaultSessionError("corrupt_keyring");
  }
  const recovery = record.wrappedKeyRecovery ?? null;
  if (
    !isEnvelope(record.wrappedKey) ||
    (recovery !== null && !isEnvelope(recovery)) ||
    typeof record.keyVersion !== "number" ||
    !Number.isInteger(record.keyVersion) ||
    record.keyVersion < 1 ||
    typeof record.updatedAt !== "string" ||
    record.updatedAt.length === 0 ||
    (record.unlockEpoch !== undefined &&
      record.unlockEpoch !== null &&
      (typeof record.unlockEpoch !== "number" || !Number.isInteger(record.unlockEpoch) || record.unlockEpoch < 1))
  ) {
    throw new VaultSessionError("corrupt_keyring");
  }
  const kdf = record.kdf as KdfParams;
  const wrappedKey = record.wrappedKey as Envelope;
  return {
    kdf: { ...kdf },
    wrappedKey: { v: 1, iv: wrappedKey.iv, ct: wrappedKey.ct },
    wrappedKeyRecovery: recovery === null ? null : { v: 1, iv: (recovery as Envelope).iv, ct: (recovery as Envelope).ct },
    keyVersion: record.keyVersion,
    updatedAt: record.updatedAt,
    ...(typeof record.unlockEpoch === "number" ? { unlockEpoch: record.unlockEpoch } : {}),
  };
}

type KeyringRow = Database["public"]["Tables"]["vault_keyring"]["Row"];
type PostgrestLikeError = { code?: string | null } | null;

export const KEYRING_TIMEOUT_MS = 8_000;

const KEYRING_COLUMNS = "kdf, wrapped_key, wrapped_key_recovery, key_version, unlock_epoch, updated_at";

function fromRow(
  row: Pick<KeyringRow, "kdf" | "wrapped_key" | "wrapped_key_recovery" | "key_version" | "updated_at"> &
    Partial<Pick<KeyringRow, "unlock_epoch">>,
) {
  return parseKeyringRecord({
    kdf: row.kdf,
    wrappedKey: row.wrapped_key,
    wrappedKeyRecovery: row.wrapped_key_recovery,
    keyVersion: row.key_version,
    updatedAt: row.updated_at,
    unlockEpoch: row.unlock_epoch ?? null,
  });
}

export function mapKeyringError(error: PostgrestLikeError): VaultSessionError {
  const code = error?.code ?? "";
  if (code === "23505") return new VaultSessionError("already_setup");
  if (/^[0-9A-Z]{5}$/.test(code) || code.startsWith("PGRST")) return new VaultSessionError("server");
  return new VaultSessionError("network");
}

async function attempt<T>(run: () => PromiseLike<T>): Promise<T> {
  try {
    return await run();
  } catch {
    throw new VaultSessionError("network");
  }
}

async function attemptInTime<T>(run: () => PromiseLike<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new VaultSessionError("network")), KEYRING_TIMEOUT_MS);
  });
  return Promise.race([attempt(run), slow]).finally(() => clearTimeout(timer));
}

export function createSupabaseKeyringRepo(supabase: SupabaseClient<Database>): KeyringRepo {
  return {
    async load(userId) {
      const { data, error } = await attemptInTime(() =>
        supabase.from("vault_keyring").select(KEYRING_COLUMNS).eq("user_id", userId).maybeSingle(),
      );
      if (error) throw mapKeyringError(error);
      return data ? fromRow(data) : null;
    },
    async create(userId, keyring) {
      const { data, error } = await attempt(() =>
        supabase
          .from("vault_keyring")
          .insert({
            user_id: userId,
            kdf: keyring.kdf,
            wrapped_key: keyring.wrappedKey,
            wrapped_key_recovery: keyring.wrappedKeyRecovery,
          })
          .select(KEYRING_COLUMNS)
          .single(),
      );
      if (error) throw mapKeyringError(error);
      return fromRow(data);
    },
    async update(userId, patch, expectedUpdatedAt) {
      const changes: Database["public"]["Tables"]["vault_keyring"]["Update"] = {};
      if (patch.kdf) changes.kdf = patch.kdf;
      if (patch.wrappedKey) changes.wrapped_key = patch.wrappedKey;
      if (patch.wrappedKeyRecovery !== undefined) changes.wrapped_key_recovery = patch.wrappedKeyRecovery;
      const { data, error } = await attempt(() =>
        supabase
          .from("vault_keyring")
          .update(changes)
          .eq("user_id", userId)
          .eq("updated_at", expectedUpdatedAt)
          .select(KEYRING_COLUMNS),
      );
      if (error) throw mapKeyringError(error);
      if (!data || data.length !== 1) throw new VaultSessionError("conflict");
      return fromRow(data[0]);
    },
    async isSessionActive() {
      const { data, error } = await attemptInTime(() => supabase.rpc("vault_session_active"));
      if (error) throw mapKeyringError(error);
      return data === true;
    },
  };
}
