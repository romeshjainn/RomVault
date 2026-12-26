# Database and local storage

How Vault stores data, how to change it safely, and how to apply migrations. Every fact here is enforced by `tests/db`, `tests/sync`, `tests/store` or `tests/backup` unless it says otherwise.

## Server schema (Supabase, `supabase/migrations`)

| Table | Holds | Encrypted |
|---|---|---|
| `vault_items` | Every item, one row each: `collection`, `envelope`, `revision`, `seq`, `deleted` | `envelope` only |
| `vault_item_revisions` | The last 20 earlier versions of each item | `envelope` |
| `vault_keyring` | Password settings (KDF) and the wrapped vault key | The key is wrapped |
| `attachments` + private storage bucket | File size, hash and wrapped file key; the file itself is in storage | File and key |
| `shares`, `share_access_log` | Share links and their views | Shared files |
| `vault_owner`, `devices`, `security_events`, `vault_recovery`, `rate_limits` | Account, devices, history, recovery, limits | Not item data |

- The server sees ids, the collection name, times, sizes and how often something changes. It never sees titles, numbers, amounts or notes.
- Each envelope is AES-GCM and bound to its user, collection and id (`lib/crypto/aad.ts`), so a row can't be moved to another item.
- Clients write only through `vault_upsert_item`, which checks the session and the base revision. `seq` grows on every write and is the sync cursor.
- `vault_migration_status()` returns the applied migration versions and names, to the owner with a live session only. It returns nothing when the project has no CLI migration history.

## On the device (IndexedDB)

| Database | Holds | Encrypted |
|---|---|---|
| `vault-<userId>` | `items` (mirror), `staging`, `outbox` (unsent changes), `attachments`, `meta` | Envelopes and encrypted files; `meta` has ids, the cursor, the wrapped keyring and encrypted queries |
| `vault-uploads-<userId>` | Files waiting to upload | Yes |
| `vault-pending-transactions`, `vault-sms` | Android balance queue, SMS state | Yes |
| `vault-device-key` | Stay-unlocked key | Non-extractable key, not ciphertext |
| `vault-keyring`, `vault-passkey` | Wrapped keyring, passkey unlock | Wrapped |
| `vault-error-log` | Redacted errors, at most 500 | No |

All of them are at version 1. **Don't raise the version of `vault-<userId>`:** a rolled-back build couldn't open it. Use a new database, or a new key in `meta`.

### How updates and rollbacks keep data

- A build skips rows whose collection it doesn't know, and its cursor moves past them. The mirror therefore holds one record, `~collections`, naming the collections and cursor it was built with.
- If that record is missing, different or behind the cursor, the next online sync reads everything once from the start. This covers an update, a rollback followed by an update, and an old tab left open. Until it finishes, the old copy still works offline; if it is interrupted, it starts again. Unsent changes are never touched.
- A change in the outbox with an unknown collection is kept, counted as pending, and sent once the app is updated.
- **Limit:** builds released before 14 Dec 2026 delete such outbox entries. Don't roll back to one while a device still has unsent changes.

### Writes that belong together

`actions.commit` (and `commitSaved`, which waits for the result) writes every item of a batch to the outbox in one transaction: all or none. On failure the screen goes back to the earlier values. The batch is still *sent* item by item, so another device can briefly see half of it.

## Known limit: one balance changed on two devices

Conflicts are settled per item, and the newer edit wins. Example: the web app, offline, posts a salary at 10:00; the phone saves an SMS balance at 11:00. After both sync, the bank balance is the phone's, while the salary record and the moved reminder stay. Marking the salary again says it's already recorded. The replaced balance is kept in `vault_item_revisions`.

Vault doesn't add the salary back, because it can't tell whether it is already included. The balance a bank states at 11:00 normally contains the 10:00 salary, so adding it again would count it twice. Solving this properly means calculating balances from records, which is a redesign.

When a `bankAccounts`, `creditCards` or `holdings` item is settled with winner `server`, the sync message and the "Needs review" list say to check that the balance includes your recent entries (`balanceMayBeReplaced`). To correct it, set the right balance by hand.

## Add a collection

1. Write a **new** migration that replaces `vault_items_collection_check` with the full list plus the new name. Copy the newest one; never edit an applied one.
2. Add the name to `VAULT_COLLECTIONS` (`lib/sync/schema.ts`), `VaultCollection` (`lib/supabase/database.types.ts`), `BACKUP_COLLECTIONS` (`lib/backup/format.ts`), and `Collections`, `COLLECTION_KEYS` and `emptyCollections` (`lib/vault-store-core.ts`). Add the type to `lib/types.ts`.
3. Add the file name to `lib/migrations/schema-list.ts`.
4. Add a sample to `tests/backup/all-collections.test.ts`, and update the deployed version in `tests/db/upgrade.test.ts`.
5. Apply the migration **before** deploying the app. Until then the server refuses the new items; they stay on the device as failed changes, and **Sync now** sends them once the migration is in.

Older apps can't restore a backup containing a collection they don't know; they refuse the whole file. New apps restore old backups.

New fields inside an item need no migration. Make them optional.

## Apply migrations

Take a backup first (Settings > Data & Offline, and `scripts/backup-db.sh` for the server). Then, in the project folder:

```
npx supabase@latest login
npx supabase@latest link --project-ref <ref>
npx supabase@latest migration list --remote
```

- **Every old version appears under Remote:** run `npx supabase@latest db push --remote --dry-run`, check that it lists only the new files, then run `npx supabase@latest db push --remote`.
- **Remote is empty although the app works:** the tables were created without the CLI. Don't push yet. First check that each old migration really is in the database; for the newest one, the collection check must include `transactions`:

  ```sql
  select pg_get_constraintdef(oid) from pg_constraint where conname = 'vault_items_collection_check';
  select to_regclass('public.vault_recovery'), to_regclass('public.vault_owner'), to_regprocedure('public.vault_storage_has_room(text)');
  ```

  Then mark the old ones as applied. This only writes history; it runs no SQL from them:

  ```
  npx supabase@latest migration repair --remote --status applied 20261128000100 20261128000200 20261128000300 20261128000400 20261128000500 20261129000100 20261130000100 20261201000100 20261201000200 20261211000100 20261211000200
  npx supabase@latest migration list --remote
  npx supabase@latest db push --remote --dry-run
  npx supabase@latest db push --remote
  ```

  Never mark one that isn't in the database: it would be skipped for good. If an old one did run again, the first file stops with "already exists" before changing anything.

After pushing, Settings > About should show everything as applied. Without CLI history it shows "unknown" and keeps the Money Owed move locked.

### Is it safe on the live database?

- `20261214000100_debts_collection.sql` locks `vault_items` while it rechecks the existing rows. For a personal vault that should take well under a second, but it wasn't timed on the live database. If a long query is running it waits, and sync waits behind it; sync retries on its own.
- `20261214000200_migration_status.sql` only adds a function.
- Both can be run again with no effect. Run the first one again only while it is the newest migration that lists collections; otherwise it would remove a later name from the list.
- `node scripts/check-migrations.mjs` rejects statements that delete data unless they are marked.
