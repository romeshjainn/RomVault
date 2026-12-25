"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useOnlineStatus } from "@/lib/pwa/use-online-status";
import { SCHEMA_MIGRATIONS } from "@/lib/migrations/schema-list";
import { loadSchemaStatuses, type SchemaStatus } from "@/lib/migrations/schema-status";

export type SchemaCheck = {
  statuses: Record<string, SchemaStatus>;
  online: boolean;
  checking: boolean;
  check: () => Promise<void>;
};

function readStatuses(online: boolean) {
  return loadSchemaStatuses(SCHEMA_MIGRATIONS, () => createClient().rpc("vault_migration_status" as never) as unknown as PromiseLike<{ data: unknown; error: unknown }>, online);
}

export function useSchemaStatuses(): SchemaCheck {
  const online = useOnlineStatus();
  const [statuses, setStatuses] = useState<Record<string, SchemaStatus>>(() => Object.fromEntries(SCHEMA_MIGRATIONS.map((item) => [item.version, "unknown" as SchemaStatus])));
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    void readStatuses(online).then((next) => {
      if (!active) return;
      setStatuses(next);
      setChecking(false);
    });
    return () => {
      active = false;
    };
  }, [online]);

  async function check() {
    setChecking(true);
    setStatuses(await readStatuses(online));
    setChecking(false);
  }

  return { statuses, online, checking, check };
}
