import "fake-indexeddb/auto";
import { describe, expect, it, vi } from "vitest";
import { VaultSessionError } from "@/lib/vault/errors";
import {
  KEYRING_TIMEOUT_MS,
  createSupabaseKeyringRepo,
  mapKeyringError,
  parseKeyringRecord,
  type KeyringRecord,
} from "@/lib/vault/keyring";
import { clearCachedKeyring, createIdbKeyringCache, isOfflineEnabled, OFFLINE_ENABLED_KEY } from "@/lib/vault/keyring-cache";
import { fastKdfParams, MemoryStorage, USER_ID } from "./fixtures";

const env = { v: 1 as const, iv: "AAAAAAAAAAAAAAAA", ct: "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB" };

function record(): KeyringRecord {
  return { kdf: fastKdfParams(), wrappedKey: env, wrappedKeyRecovery: env, keyVersion: 1, updatedAt: "2026-11-28T00:00:00+00:00" };
}

describe("parseKeyringRecord", () => {
  it("accepts a valid record and strips unknown fields", () => {
    const parsed = parseKeyringRecord({ ...record(), extra: "x", wrappedKey: { ...env, junk: 1 } });
    expect(parsed).not.toHaveProperty("extra");
    expect(parsed.wrappedKey).toEqual(env);
  });

  it.each([
    ["weak kdf", { kdf: { ...fastKdfParams(), memoryKiB: 8 } }],
    ["bad envelope", { wrappedKey: { v: 2, iv: "a", ct: "b" } }],
    ["bad recovery", { wrappedKeyRecovery: "nope" }],
    ["bad version", { keyVersion: 0 }],
    ["missing updatedAt", { updatedAt: "" }],
  ])("rejects %s", (_label, patch) => {
    expect(() => parseKeyringRecord({ ...record(), ...patch })).toThrow(VaultSessionError);
  });
});

describe("IndexedDB keyring cache", () => {
  it("stores, reads and deletes per user", async () => {
    const cache = createIdbKeyringCache()!;
    const value = record();
    await cache.put(USER_ID, value);
    expect(await cache.get(USER_ID)).toEqual(value);
    expect(await cache.get("someone-else")).toBeNull();
    await clearCachedKeyring(USER_ID);
    expect(await cache.get(USER_ID)).toBeNull();
  });

  it("refuses to cache malformed records", async () => {
    const cache = createIdbKeyringCache()!;
    await expect(cache.put(USER_ID, { ...record(), keyVersion: -1 })).rejects.toThrow(VaultSessionError);
  });

  it("reads the shared offline flag", () => {
    const storage = new MemoryStorage();
    expect(isOfflineEnabled(storage)).toBe(false);
    storage.setItem(OFFLINE_ENABLED_KEY, "1");
    expect(isOfflineEnabled(storage)).toBe(true);
    storage.setItem(OFFLINE_ENABLED_KEY, "true");
    expect(isOfflineEnabled(storage)).toBe(true);
    storage.setItem(OFFLINE_ENABLED_KEY, "0");
    expect(isOfflineEnabled(storage)).toBe(false);
  });
});

type Call = { method: string; args: unknown[] };

function fakeSupabase(result: { data: unknown; error: unknown } | (() => never)) {
  const calls: Call[] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "insert", "update", "maybeSingle", "single"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push({ method, args });
      return builder;
    };
  }
  builder.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
    try {
      return Promise.resolve(typeof result === "function" ? result() : result).then(resolve, reject);
    } catch (error) {
      return Promise.reject(error).then(resolve, reject);
    }
  };
  const client = {
    from: (table: string) => {
      calls.push({ method: "from", args: [table] });
      return builder;
    },
  };
  return { client: client as never, calls };
}

const row = {
  kdf: fastKdfParams(),
  wrapped_key: env,
  wrapped_key_recovery: null,
  key_version: 1,
  updated_at: "2026-11-28T10:00:00.123456+00:00",
};

describe("Supabase keyring repo", () => {
  it("loads the caller's row and maps it", async () => {
    const { client, calls } = fakeSupabase({ data: row, error: null });
    const loaded = await createSupabaseKeyringRepo(client).load(USER_ID);
    expect(loaded).toMatchObject({ wrappedKeyRecovery: null, updatedAt: row.updated_at, keyVersion: 1 });
    expect(calls).toContainEqual({ method: "from", args: ["vault_keyring"] });
    expect(calls).toContainEqual({ method: "eq", args: ["user_id", USER_ID] });
  });

  it("bounds the request and treats a timeout as a network error", async () => {
    vi.useFakeTimers();
    try {
      const hanging: Record<string, () => unknown> = { select: () => hanging, eq: () => hanging, maybeSingle: () => new Promise(() => undefined) };
      const loading = createSupabaseKeyringRepo({ from: () => hanging } as never).load(USER_ID);
      const rejected = expect(loading).rejects.toMatchObject({ code: "network" });
      await vi.advanceTimersByTimeAsync(KEYRING_TIMEOUT_MS);
      await rejected;
    } finally {
      vi.useRealTimers();
    }
  });

  it("returns null when no row exists", async () => {
    const { client } = fakeSupabase({ data: null, error: null });
    expect(await createSupabaseKeyringRepo(client).load(USER_ID)).toBeNull();
  });

  it("creates with snake_case columns", async () => {
    const { client, calls } = fakeSupabase({ data: row, error: null });
    await createSupabaseKeyringRepo(client).create(USER_ID, { kdf: row.kdf, wrappedKey: env, wrappedKeyRecovery: env });
    expect(calls.find((c) => c.method === "insert")?.args[0]).toEqual({
      user_id: USER_ID,
      kdf: row.kdf,
      wrapped_key: env,
      wrapped_key_recovery: env,
    });
  });

  it("updates with an optimistic-concurrency guard on updated_at", async () => {
    const { client, calls } = fakeSupabase({ data: [row], error: null });
    await createSupabaseKeyringRepo(client).update(USER_ID, { wrappedKeyRecovery: env }, "2026-11-28T09:00:00+00:00");
    expect(calls.find((c) => c.method === "update")?.args[0]).toEqual({ wrapped_key_recovery: env });
    expect(calls).toContainEqual({ method: "eq", args: ["updated_at", "2026-11-28T09:00:00+00:00"] });
  });

  it("reports a conflict when no row matched", async () => {
    const { client } = fakeSupabase({ data: [], error: null });
    await expect(createSupabaseKeyringRepo(client).update(USER_ID, { wrappedKey: env }, "x")).rejects.toMatchObject({
      code: "conflict",
    });
  });

  it("maps errors without leaking details", async () => {
    expect(mapKeyringError({ code: "23505" }).code).toBe("already_setup");
    expect(mapKeyringError({ code: "42501" }).code).toBe("server");
    expect(mapKeyringError({ code: "PGRST116" }).code).toBe("server");
    expect(mapKeyringError({ code: "" }).code).toBe("network");
    const { client } = fakeSupabase(() => {
      throw new TypeError("Failed to fetch secret-token");
    });
    const error = await createSupabaseKeyringRepo(client).load(USER_ID).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "network" });
    expect((error as Error).message).not.toContain("secret");
  });

  it("rejects a corrupt row from the server", async () => {
    const { client } = fakeSupabase({ data: { ...row, kdf: { alg: "pbkdf2" } }, error: null });
    await expect(createSupabaseKeyringRepo(client).load(USER_ID)).rejects.toMatchObject({ code: "corrupt_keyring" });
  });
});
