"use client";

import { useEffect, useState } from "react";
import { CircleAlert, CircleDashed, Copy, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { copyText } from "@/lib/use-copy";
import { createClient } from "@/lib/supabase/client";
import { useOnlineStatus } from "@/lib/pwa/use-online-status";
import { useVault } from "@/lib/vault-store";
import { DATA_MIGRATIONS } from "@/lib/migrations/registry";
import { SCHEMA_MIGRATIONS, SCHEMA_PUSH_COMMAND } from "@/lib/migrations/schema-list";
import { loadSchemaStatuses, pendingSchema, pushInstructions, type SchemaStatus } from "@/lib/migrations/schema-status";
import { blockedReason, migrationStatus, runDataMigration, type DataMigration } from "@/lib/migrations/runner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDeleteDialog } from "@/components/common/confirm-delete-dialog";
import { SettingsGroup } from "@/components/settings/settings-group";

const SCHEMA_LABEL: Record<SchemaStatus, string> = { applied: "Applied", pending: "Pending", unknown: "Unknown" };

function titleOf(name: string) {
  const text = name.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function readStatuses(online: boolean) {
  return loadSchemaStatuses(SCHEMA_MIGRATIONS, () => createClient().rpc("vault_migration_status" as never) as unknown as PromiseLike<{ data: unknown; error: unknown }>, online);
}

export function MigrationsSection({ onPendingChange }: { onPendingChange?: (count: number) => void }) {
  const vault = useVault();
  const online = useOnlineStatus();
  const history = vault.preferences.migrationsApplied ?? [];
  const [statuses, setStatuses] = useState<Record<string, SchemaStatus>>(() => Object.fromEntries(SCHEMA_MIGRATIONS.map((item) => [item.version, "unknown" as SchemaStatus])));
  const [checking, setChecking] = useState(false);
  const [running, setRunning] = useState<string | null>(null);
  const [failed, setFailed] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState<DataMigration | null>(null);

  useEffect(() => {
    let active = true;
    void readStatuses(online).then((next) => active && setStatuses(next));
    return () => {
      active = false;
    };
  }, [online]);

  async function check() {
    setChecking(true);
    setStatuses(await readStatuses(online));
    setChecking(false);
  }

  function apply(migration: DataMigration) {
    setRunning(migration.id);
    const result = runDataMigration(migration, {
      state: vault,
      history,
      schema: SCHEMA_MIGRATIONS,
      statuses,
      commit: (saves) => vault.actions.commit(saves),
      record: (next) => vault.actions.setPreference("migrationsApplied", next),
      now: () => new Date().toISOString(),
    });
    setRunning(null);
    if (result.ok) {
      setFailed((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => id !== migration.id)));
      toast.success(result.changed ? "Migration applied" : "Nothing to migrate", { description: migration.title });
    } else {
      setFailed((prev) => ({ ...prev, [migration.id]: result.reason }));
      toast.error("Migration didn't finish", { description: result.reason });
    }
  }

  const failedIds = new Set(Object.keys(failed));
  const dataItems = DATA_MIGRATIONS.map((migration) => ({ migration, status: migrationStatus(migration, vault, history, failedIds, running) })).filter(
    (item) => item.status !== "none" && item.status !== "applied"
  );
  const pendingSchemaItems = pendingSchema(SCHEMA_MIGRATIONS, statuses);
  const pendingCount = dataItems.length + pendingSchemaItems.length;
  const nothingPending = pendingCount === 0;

  useEffect(() => {
    onPendingChange?.(pendingCount);
  }, [pendingCount, onPendingChange]);

  return (
    <div className="space-y-6">
      <SettingsGroup title="Data migrations" description="Updates to your encrypted data. They only run when you confirm.">
        {dataItems.length === 0 ? (
          <p className="px-4 py-4 text-sm text-muted-foreground md:px-5">{nothingPending ? "No migrations available" : "No data migrations pending"}</p>
        ) : (
          dataItems.map(({ migration, status }) => {
            const blocked = blockedReason(migration, SCHEMA_MIGRATIONS, statuses);
            const message = failed[migration.id] ?? blocked;
            return (
              <div key={migration.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 md:px-5">
                <div className="min-w-0 flex-1 basis-56">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium">{migration.title}</p>
                    <Badge variant={status === "failed" ? "destructive" : "secondary"}>{status === "applying" ? "Applying" : status === "failed" ? "Failed" : "Pending"}</Badge>
                  </div>
                  <p className="mt-0.5 text-xs/5 text-muted-foreground">{migration.description}</p>
                  {message && <p role="status" className="mt-1 text-xs/5 text-destructive">{message}</p>}
                </div>
                <Button className="h-11 px-4 md:h-10" disabled={status === "applying" || blocked !== null} onClick={() => setConfirm(migration)}>
                  {status === "applying" ? <Loader2 className="motion-safe:animate-spin" aria-hidden /> : null}
                  {status === "failed" ? "Retry" : "Apply"}
                </Button>
              </div>
            );
          })
        )}
      </SettingsGroup>

      <SettingsGroup title="Database migrations" description="Applied to your Supabase database with the CLI. Vault can only read their status.">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-5">
          <p className="text-xs/5 text-muted-foreground">
            {pendingSchemaItems.length > 0 ? `${pendingSchemaItems.length} pending` : !online ? "Offline: status unknown" : Object.values(statuses).includes("unknown") ? "Status unknown" : "Nothing pending"}
          </p>
          <Button variant="outline" className="h-11 px-4 md:h-10" disabled={checking} onClick={() => void check()}>
            <RefreshCw className={checking ? "motion-safe:animate-spin" : undefined} aria-hidden />
            Check again
          </Button>
        </div>
        {pendingSchemaItems.length > 0 && (
          <div className="space-y-2 px-4 py-3.5 md:px-5">
            <p className="text-sm font-medium">To apply the pending ones</p>
            <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg border bg-subtle p-3 font-mono text-xs/5">{pushInstructions(pendingSchemaItems)}</pre>
            <Button variant="outline" className="h-11 px-4 md:h-10" onClick={() => void copyText(SCHEMA_PUSH_COMMAND, "command", { clearAfterMs: null })}>
              <Copy aria-hidden />
              Copy command
            </Button>
          </div>
        )}
        {SCHEMA_MIGRATIONS.filter((item) => statuses[item.version] !== "applied").map((item) => {
          const status = statuses[item.version] ?? "unknown";
          const Icon = status === "pending" ? CircleAlert : CircleDashed;
          return (
            <div key={item.version} className="flex items-center justify-between gap-3 px-4 py-3 md:px-5">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{titleOf(item.name)}</p>
                <p className="truncate font-mono text-xs tabular-nums text-muted-foreground">{item.file}</p>
              </div>
              <Badge variant={status === "pending" ? "destructive" : "secondary"} className="shrink-0">
                <Icon aria-hidden />
                {SCHEMA_LABEL[status]}
              </Badge>
            </div>
          );
        })}
      </SettingsGroup>

      <ConfirmDeleteDialog
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={confirm?.title ?? ""}
        description={`${confirm?.description ?? ""} It is safe to retry if anything goes wrong.`}
        confirmLabel="Apply"
        tone="default"
        onConfirm={() => {
          const target = confirm;
          setConfirm(null);
          if (target) apply(target);
        }}
      />
    </div>
  );
}
