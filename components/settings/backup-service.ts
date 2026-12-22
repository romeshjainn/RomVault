import type { SupabaseClient } from "@supabase/supabase-js";
import { keyringAad } from "@/lib/crypto/aad";
import { isVaultCryptoError } from "@/lib/crypto/errors";
import { assertKdfParams, deriveMasterKey } from "@/lib/crypto/kdf";
import { unwrapKey } from "@/lib/crypto/keys";
import {
  createBackup,
  restoreBackup,
  type BackupProgress,
  type BackupSourceAttachment,
  type CreateBackupResult,
  type RestoreMode,
  type RestoreReport,
  type RestoreWriter,
} from "@/lib/backup";
import { saveObjectUrl } from "@/components/files/save-file";
import { downloadAttachmentCiphertext, storeEncryptedAttachment } from "@/lib/files/attachments";
import type { AttachmentBlobCache } from "@/lib/files/types";
import type { Database, Tables } from "@/lib/supabase/database.types";
import { recordSecurityEvent } from "@/lib/sync/security-events";

export type BackupClient = SupabaseClient<Database>;

export type BackupServiceErrorCode = "wrong_password" | "key_derivation_failed" | "no_keyring" | "network" | "offline" | "session_ended";

const MESSAGES: Record<BackupServiceErrorCode, string> = {
  wrong_password: "Incorrect master password.",
  key_derivation_failed: "Vault couldn't check your master password on this device. Close other tabs or apps and try again.",
  no_keyring: "Your vault keys couldn't be loaded. Reload Vault and try again.",
  network: "Vault couldn't reach the server. Check your connection and try again.",
  offline: "You're offline. Backups and restores need a connection.",
  session_ended: "Your session ended. Sign in again, then try again.",
};

export class BackupServiceError extends Error {
  readonly code: BackupServiceErrorCode;
  readonly fatal: boolean;

  constructor(code: BackupServiceErrorCode) {
    super(MESSAGES[code]);
    this.name = "BackupServiceError";
    this.code = code;
    this.fatal = code === "session_ended";
  }
}

export const STORAGE_QUOTA_BYTES = 1024 ** 3;
const PAGE_SIZE = 500;

type ItemRow = Pick<Tables<"vault_items">, "id" | "collection" | "envelope" | "deleted" | "client_updated_at" | "revision" | "seq">;
type AttachmentRow = BackupSourceAttachment;

function assertOnline() {
  if (typeof navigator !== "undefined" && navigator.onLine === false) throw new BackupServiceError("offline");
}

async function query<T>(run: () => PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  let result: { data: T | null; error: unknown };
  try {
    result = await run();
  } catch {
    throw new BackupServiceError("network");
  }
  if (result.error || result.data === null) throw new BackupServiceError("network");
  return result.data;
}

export async function assertSessionActive(supabase: Pick<BackupClient, "rpc">) {
  let result;
  try {
    result = await supabase.rpc("vault_session_active");
  } catch {
    return;
  }
  if (!result.error && result.data === false) throw new BackupServiceError("session_ended");
}

function isSessionRevoked(error: { message?: unknown; code?: unknown }) {
  return typeof error.message === "string" && error.message.includes("VAULT_SESSION_REVOKED");
}

function loadKeyring(supabase: BackupClient, userId: string) {
  return supabase.from("vault_keyring").select("kdf,wrapped_key").eq("user_id", userId).maybeSingle();
}

export async function unlockExtractableVaultKey(supabase: BackupClient, userId: string, password: string) {
  let result: Awaited<ReturnType<typeof loadKeyring>>;
  try {
    result = await loadKeyring(supabase, userId);
  } catch {
    throw new BackupServiceError("network");
  }
  if (result.error) throw new BackupServiceError("network");
  const keyring = result.data;
  if (!keyring) {
    await assertSessionActive(supabase);
    throw new BackupServiceError("no_keyring");
  }
  try {
    assertKdfParams(keyring.kdf);
  } catch {
    throw new BackupServiceError("no_keyring");
  }
  let masterKey: CryptoKey;
  try {
    masterKey = await deriveMasterKey(password, keyring.kdf);
  } catch (error) {
    if (isVaultCryptoError(error) && error.code === "invalid_key_material") throw new BackupServiceError("wrong_password");
    throw new BackupServiceError("key_derivation_failed");
  }
  try {
    const vaultKey = await unwrapKey(keyring.wrapped_key, masterKey, keyringAad(userId, "master"), { extractable: true });
    return { vaultKey, keyring };
  } catch (error) {
    if (isVaultCryptoError(error) && error.code === "invalid_envelope") throw new BackupServiceError("no_keyring");
    throw new BackupServiceError("wrong_password");
  }
}

export async function fetchItemRows(supabase: BackupClient): Promise<ItemRow[]> {
  const rows: ItemRow[] = [];
  let cursor = 0;
  for (;;) {
    const page = await query(() =>
      supabase
        .from("vault_items")
        .select("id,collection,envelope,deleted,client_updated_at,revision,seq")
        .gt("seq", cursor)
        .order("seq", { ascending: true })
        .limit(PAGE_SIZE),
    );
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
    cursor = page[page.length - 1].seq;
  }
}

export async function fetchAttachmentRows(supabase: BackupClient): Promise<AttachmentRow[]> {
  const rows: AttachmentRow[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const page = await query(() =>
      supabase
        .from("attachments")
        .select("id,item_id,size_bytes,sha256,wrapped_key,deleted")
        .order("id", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1),
    );
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

export async function fetchStorageUsage(supabase: BackupClient): Promise<{ bytes: number; files: number }> {
  const rows = await fetchAttachmentRows(supabase);
  const live = rows.filter((row) => !row.deleted);
  return { bytes: live.reduce((sum, row) => sum + row.size_bytes, 0), files: live.length };
}

type ExportOptions = {
  supabase: BackupClient;
  userId: string;
  password: string;
  cache?: AttachmentBlobCache | null;
  beforeExport?: () => Promise<unknown>;
  onProgress?: (progress: BackupProgress) => void;
};

export async function exportBackup(options: ExportOptions): Promise<CreateBackupResult> {
  const { supabase, userId } = options;
  assertOnline();
  const { vaultKey, keyring } = await unlockExtractableVaultKey(supabase, userId, options.password);
  await options.beforeExport?.().catch(() => undefined);
  const [rows, attachments] = await Promise.all([fetchItemRows(supabase), fetchAttachmentRows(supabase)]);
  const result = await createBackup({
    userId,
    vaultKey,
    keyring,
    rows,
    attachments,
    fetchAttachment: (id) => {
      const row = attachments.find((attachment) => attachment.id === id);
      if (!row) return Promise.reject(new Error("missing attachment"));
      return downloadAttachmentCiphertext({
        attachment: { id: row.id, sha256: row.sha256, sizeBytes: row.size_bytes },
        userId,
        supabase,
        cache: options.cache ?? null,
      });
    },
    onProgress: options.onProgress,
  });
  await recordSecurityEvent(supabase, "backup_exported");
  return result;
}

export function createRestoreWriter(supabase: BackupClient, userId: string, revisions: ReadonlyMap<string, number>): RestoreWriter {
  return {
    async writeItem(item) {
      const { data, error } = await supabase.rpc("vault_upsert_item", {
        p_id: item.id,
        p_collection: item.collection,
        p_envelope: item.envelope,
        p_base_revision: revisions.get(item.id) ?? 0,
        p_deleted: false,
        p_client_updated_at: item.clientUpdatedAt ?? new Date().toISOString(),
      });
      if (error && isSessionRevoked(error)) throw new BackupServiceError("session_ended");
      if (error) throw new Error(typeof error.message === "string" && error.message.includes("VAULT_QUOTA_EXCEEDED") ? "VAULT_QUOTA_EXCEEDED" : "write failed");
      if (!data || data.status !== "ok") throw new Error("conflict");
    },
    async writeAttachment(attachment) {
      if (attachment.exists) {
        if (attachment.rekeyed) throw new Error("attachment exists with a different key");
        return;
      }
      await storeEncryptedAttachment({
        id: attachment.id,
        itemId: attachment.itemId,
        sizeBytes: attachment.sizeBytes,
        sha256: attachment.sha256,
        wrappedKey: attachment.wrappedKey,
        ciphertext: attachment.ciphertext,
        userId,
        supabase,
      });
    },
  };
}

type RestoreOptions = {
  supabase: BackupClient;
  userId: string;
  vaultKey: CryptoKey;
  text: string;
  password: string;
  mode: RestoreMode;
  onProgress?: (progress: BackupProgress) => void;
};

export async function restoreFromBackup(options: RestoreOptions): Promise<RestoreReport> {
  const { supabase, userId } = options;
  assertOnline();
  const [rows, attachments] = await Promise.all([fetchItemRows(supabase), fetchAttachmentRows(supabase)]);
  const revisions = new Map(rows.map((row) => [row.id, row.revision]));
  const report = await restoreBackup({
    text: options.text,
    password: options.password,
    userId,
    vaultKey: options.vaultKey,
    mode: options.mode,
    existing: {
      itemIds: rows.filter((row) => !row.deleted).map((row) => row.id),
      attachmentIds: attachments.filter((row) => !row.deleted).map((row) => row.id),
      deletedAttachmentIds: attachments.filter((row) => row.deleted).map((row) => row.id),
    },
    writer: createRestoreWriter(supabase, userId, revisions),
    onProgress: options.onProgress,
  });
  if (report.items.restored + report.attachments.restored > 0) await recordSecurityEvent(supabase, "backup_restored");
  return report;
}

export async function downloadTextFile(text: string, filename: string, type: string): Promise<boolean> {
  const url = URL.createObjectURL(new Blob([text], { type }));
  try {
    return await saveObjectUrl(url, filename);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
