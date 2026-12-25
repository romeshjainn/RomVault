"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useVault } from "@/lib/vault-store";
import { DATA_MIGRATIONS } from "@/lib/migrations/registry";
import { SCHEMA_MIGRATIONS } from "@/lib/migrations/schema-list";
import { blockedReason, migrationStatus, runDataMigration, type DataMigration } from "@/lib/migrations/runner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDeleteDialog } from "@/components/common/confirm-delete-dialog";
import type { SchemaCheck } from "@/components/about/use-schema-statuses";
import { SettingsGroup } from "@/components/settings/settings-group";

function blockedMessage({ online, checking }: SchemaCheck) {
  if (!online) return "Connect to the internet to apply this.";
  if (checking) return "Checking whether this can be applied…";
  return "This is waiting for a database update. See Advanced below.";
}

export function DataUpdatesSection({ schema }: { schema: SchemaCheck }) {
  const vault = useVault();
  const history = vault.preferences.migrationsApplied ?? [];
  const [running, setRunning] = useState<string | null>(null);
  const [failed, setFailed] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState<DataMigration | null>(null);

  function apply(migration: DataMigration) {
    setRunning(migration.id);
    const result = runDataMigration(migration, {
      state: vault,
      history,
      schema: SCHEMA_MIGRATIONS,
      statuses: schema.statuses,
      commit: (saves) => vault.actions.commit(saves),
      record: (next) => vault.actions.setPreference("migrationsApplied", next),
      now: () => new Date().toISOString(),
    });
    setRunning(null);
    if (result.ok) {
      setFailed((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => id !== migration.id)));
      toast.success(result.changed ? "Update applied" : "Nothing to update", { description: migration.title });
    } else {
      setFailed((prev) => ({ ...prev, [migration.id]: result.reason }));
      toast.error("Update didn't finish", { description: result.reason });
    }
  }

  const failedIds = new Set(Object.keys(failed));
  const items = DATA_MIGRATIONS.map((migration) => ({ migration, status: migrationStatus(migration, vault, history, failedIds, running) })).filter(
    (item) => item.status !== "none" && item.status !== "applied"
  );

  return (
    <>
      {items.length > 0 && (
        <SettingsGroup
          title="Updates to your data"
          description={items.length === 1 ? "1 update needs to be applied to your data." : `${items.length} updates need to be applied to your data.`}
        >
          {items.map(({ migration, status }) => {
            const blocked = blockedReason(migration, SCHEMA_MIGRATIONS, schema.statuses) !== null;
            const failure = failed[migration.id];
            return (
              <div key={migration.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 md:px-5">
                <div className="min-w-0 flex-1 basis-56">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium">{migration.title}</p>
                    {status === "failed" && <Badge variant="destructive">Failed</Badge>}
                  </div>
                  <p className="mt-0.5 text-xs/5 text-muted-foreground">{migration.description}</p>
                  {failure ? (
                    <p role="status" className="mt-1 text-xs/5 text-destructive">
                      {failure}
                    </p>
                  ) : (
                    blocked && (
                      <p role="status" className="mt-1 text-xs/5 text-muted-foreground">
                        {blockedMessage(schema)}
                      </p>
                    )
                  )}
                </div>
                <Button className="h-11 px-4 md:h-10" disabled={status === "applying" || blocked} onClick={() => setConfirm(migration)}>
                  {status === "applying" ? <Loader2 className="motion-safe:animate-spin" aria-hidden /> : null}
                  {status === "failed" ? "Retry" : "Apply"}
                </Button>
              </div>
            );
          })}
        </SettingsGroup>
      )}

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
    </>
  );
}
