export type SchemaMigration = { version: string; name: string; file: string };

const FILES = [
  "20261128000100_vault_core.sql",
  "20261128000200_attachments_shares_devices.sql",
  "20261128000300_storage.sql",
  "20261128000400_rate_limits_maintenance.sql",
  "20261128000500_sessions_security_epoch.sql",
  "20261129000100_storage_quota.sql",
  "20261130000100_single_owner.sql",
  "20261201000100_holdings_collection.sql",
  "20261201000200_reminders_collection.sql",
  "20261211000100_remote_recovery.sql",
  "20261211000200_transactions_collection.sql",
  "20261214000100_debts_collection.sql",
  "20261214000200_migration_status.sql",
  "20261222000100_sign_in_failure_events.sql",
];

export function parseMigrationFile(file: string): SchemaMigration | null {
  const match = /^(\d{14})_(.+)\.sql$/.exec(file);
  return match ? { version: match[1], name: match[2], file } : null;
}

export const SCHEMA_MIGRATIONS: readonly SchemaMigration[] = FILES.map((file) => parseMigrationFile(file)).filter(
  (item): item is SchemaMigration => item !== null
);

export const SCHEMA_PUSH_COMMAND = "npx supabase@latest db push --remote";
