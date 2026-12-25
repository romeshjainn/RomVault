"use client";

import { CircleAlert, CircleDashed, Copy, RefreshCw } from "lucide-react";
import { copyText } from "@/lib/use-copy";
import { SCHEMA_MIGRATIONS, SCHEMA_PUSH_COMMAND } from "@/lib/migrations/schema-list";
import { pendingSchema, pushInstructions, type SchemaStatus } from "@/lib/migrations/schema-status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { SchemaCheck } from "@/components/about/use-schema-statuses";
import { SettingsGroup } from "@/components/settings/settings-group";

const SCHEMA_LABEL: Record<SchemaStatus, string> = { applied: "Applied", pending: "Pending", unknown: "Unknown" };

function titleOf(name: string) {
  const text = name.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function MigrationsSection({ schema }: { schema: SchemaCheck }) {
  const { statuses, online, checking, check } = schema;
  const pendingSchemaItems = pendingSchema(SCHEMA_MIGRATIONS, statuses);

  return (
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
  );
}
