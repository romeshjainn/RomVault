import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { VAULT_COLLECTIONS } from "@/lib/sync/schema";
import { envelope, kdf, PERMISSION_DENIED } from "./fixtures";
import { createTestDb, listMigrations, type TestDb } from "./harness";

const DEPLOYED = "20261211000200";
const OLD_COLLECTIONS = VAULT_COLLECTIONS.filter((name) => name !== "debts");
const STATUS_SQL = "select * from public.vault_migration_status()";

const CATALOG: Record<string, string> = {
  policies: "select schemaname, tablename, policyname, roles::text, cmd, qual, with_check from pg_policies order by 1, 2, 3",
  tableGrants:
    "select table_schema, table_name, grantee, privilege_type from information_schema.role_table_grants where table_schema in ('public', 'storage') order by 1, 2, 3, 4",
  columnGrants:
    "select table_name, column_name, grantee, privilege_type from information_schema.role_column_grants where table_schema = 'public' order by 1, 2, 3, 4",
  functions:
    "select p.oid::regprocedure::text as name, p.proacl::text, p.prosecdef, md5(p.prosrc) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname <> 'vault_migration_status' order by 1",
  triggers: "select c.oid::regclass::text as tbl, t.tgname, t.tgenabled::text, pg_get_triggerdef(t.oid) from pg_trigger t join pg_class c on c.oid = t.tgrelid where not t.tgisinternal order by 1, 2",
  rls: "select oid::regclass::text as name, relrowsecurity, relforcerowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1",
  indexes: "select indexname, indexdef from pg_indexes where schemaname = 'public' order by 1",
  constraints:
    "select conrelid::regclass::text as tbl, conname, convalidated, pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace and conname not in ('vault_items_collection_check', 'security_events_kind_check') order by 1, 2",
};

const ROWS: Record<string, string> = {
  items: "select * from public.vault_items order by seq",
  revisions: "select * from public.vault_item_revisions order by item_id, revision",
  keyring: "select * from public.vault_keyring",
  owner: "select * from public.vault_owner",
  sessions: "select * from auth.sessions order by id",
};

async function snapshot(db: TestDb, queries: Record<string, string>) {
  const out: Record<string, unknown[]> = {};
  for (const [name, sql] of Object.entries(queries)) out[name] = (await db.pg.query(sql)).rows;
  return out;
}

const upsert = (db: TestDb, userId: string, id: string, collection: string, base = 0) =>
  db.asUser(userId, (tx) =>
    tx.query<{ r: { status: string; revision: number } }>("select public.vault_upsert_item($1, $2, $3, $4, false, now()) as r", [id, collection, envelope(), base])
  );

describe("upgrading the deployed database", () => {
  let db: TestDb;
  let fresh: TestDb;
  let userId: string;
  let pending: string[];

  beforeAll(async () => {
    db = await createTestDb({ through: DEPLOYED });
    fresh = await createTestDb();
    pending = (await listMigrations()).filter((file) => file.slice(0, 14) > DEPLOYED);
    userId = await db.createUser();
    await db.pg.query("insert into public.vault_owner (user_id) values ($1) on conflict (singleton) do update set user_id = excluded.user_id", [userId]);
    await db.pg.query("insert into public.vault_keyring (user_id, kdf, wrapped_key) values ($1, $2, $3)", [userId, kdf(), envelope()]);
    for (const collection of OLD_COLLECTIONS) {
      await upsert(db, userId, `${collection}-1`, collection);
      await upsert(db, userId, `${collection}-1`, collection, 1);
    }
    await db.asUser(userId, (tx) => tx.query("select public.vault_upsert_item('notes-2', 'notes', $1, 0, false, now())", [envelope()]));
    await db.asUser(userId, (tx) => tx.query("select public.vault_upsert_item('notes-2', 'notes', null, 1, true, now())"));
  });

  afterAll(async () => {
    await db.close();
    await fresh.close();
  });

  it("keeps every row, policy, grant, trigger and index, and only adds the new collection and function", async () => {
    expect(pending).toEqual(["20261214000100_debts_collection.sql", "20261214000200_migration_status.sql", "20261222000100_sign_in_failure_events.sql"]);
    await expect(upsert(db, userId, "debt-1", "debts")).rejects.toMatchObject({ code: "23514" });
    await expect(db.asUser(userId, (tx) => tx.query(STATUS_SQL))).rejects.toThrow(/does not exist/);

    const rows = await snapshot(db, ROWS);
    const catalog = await snapshot(db, CATALOG);
    expect(rows.items).toHaveLength(OLD_COLLECTIONS.length + 1);
    expect(rows.revisions).toHaveLength(OLD_COLLECTIONS.length + 1);

    for (const file of pending) await db.applyMigration(file);
    expect(await snapshot(db, ROWS)).toEqual(rows);
    expect(await snapshot(db, CATALOG)).toEqual(catalog);

    expect((await upsert(db, userId, "debt-1", "debts")).rows[0].r.status).toBe("ok");
    for (const collection of OLD_COLLECTIONS) {
      expect((await upsert(db, userId, `${collection}-1`, collection, 2)).rows[0].r).toMatchObject({ status: "ok", revision: 3 });
    }
    await expect(upsert(db, userId, "x-1", "unknown")).rejects.toMatchObject({ code: "23514" });
  });

  it("can run the new migrations again without changing anything", async () => {
    const rows = await snapshot(db, ROWS);
    const catalog = await snapshot(db, CATALOG);
    for (const file of pending) await db.applyMigration(file);
    expect(await snapshot(db, ROWS)).toEqual(rows);
    expect(await snapshot(db, CATALOG)).toEqual(catalog);
  });

  it("ends in the same schema as a fresh install", async () => {
    const all = { ...CATALOG, constraints: CATALOG.constraints.replace("and conname not in ('vault_items_collection_check', 'security_events_kind_check')", ""), functions: CATALOG.functions.replace("and p.proname <> 'vault_migration_status'", "") };
    expect(await snapshot(db, all)).toEqual(await snapshot(fresh, all));
  });

  it("stops at once, with data intact, if the old migrations are run again", async () => {
    const rows = await snapshot(db, ROWS);
    await expect(db.applyMigration("20261128000100_vault_core.sql")).rejects.toThrow(/already exists/);
    expect(await snapshot(db, ROWS)).toEqual(rows);
  });

  it("shows migration status only to the owner with a live session, and nothing without CLI history", async () => {
    const otherId = await db.createUser();
    const revoked = await db.createSession(userId);
    await db.pg.query("delete from auth.sessions where id = $1", [revoked]);
    const expired = await db.createSession(userId, { notAfter: "2020-01-01T00:00:00Z" });

    expect((await db.asUser(userId, (tx) => tx.query(STATUS_SQL))).rows).toEqual([]);
    await expect(db.asUser(otherId, (tx) => tx.query(STATUS_SQL))).rejects.toThrow("VAULT_NOT_OWNER");
    await expect(db.asSession(userId, revoked, (tx) => tx.query(STATUS_SQL))).rejects.toThrow("VAULT_SESSION_REVOKED");
    await expect(db.asSession(userId, expired, (tx) => tx.query(STATUS_SQL))).rejects.toThrow("VAULT_SESSION_REVOKED");
    await expect(db.asAnon((tx) => tx.query(STATUS_SQL))).rejects.toThrow(PERMISSION_DENIED);

    await db.pg.exec(`create schema supabase_migrations;
      create table supabase_migrations.schema_migrations (version text primary key, statements text[], name text);
      insert into supabase_migrations.schema_migrations (version, name) values ('${DEPLOYED}', 'transactions_collection');`);
    expect((await db.asUser(userId, (tx) => tx.query(STATUS_SQL))).rows).toEqual([{ version: DEPLOYED, name: "transactions_collection" }]);
    await expect(db.asUser(userId, (tx) => tx.query("select * from supabase_migrations.schema_migrations"))).rejects.toThrow(PERMISSION_DENIED);
  });
});
