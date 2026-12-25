"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Download, RotateCw, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { useVault } from "@/lib/vault-store";
import { useVaultSession } from "@/lib/vault/session-provider";
import { daysUntil, formatDateTime, localDateIso, plural } from "@/lib/format";
import { totalItems } from "@/lib/selectors";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { BACKUP_STALE_DAYS } from "@/components/dashboard/attention-items";
import { BackupExportDialog } from "@/components/settings/backup-export-dialog";
import { BackupRestoreDialog } from "@/components/settings/backup-restore-dialog";
import { STORAGE_QUOTA_BYTES, fetchStorageUsage } from "@/components/settings/backup-service";
import { EraseDataButton } from "@/components/settings/erase-data-button";
import { OfflineSettings } from "@/components/settings/offline-settings";
import { SettingRow } from "@/components/settings/setting-row";
import { SettingsGroup } from "@/components/settings/settings-group";
import { formatBytes, usageSegments } from "@/components/settings/settings-format";
import { useSyncEngine } from "@/components/settings/use-sync-engine";

const SEGMENTS = 24;

type Usage = { status: "loading" } | { status: "error" } | { status: "ready"; bytes: number; files: number };
type Overlay = "export" | "restore";

function StorageUsage({ items }: { items: number }) {
  const [usage, setUsage] = useState<Usage>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    fetchStorageUsage(createClient()).then(
      (result) => active && setUsage({ status: "ready", ...result }),
      () => active && setUsage({ status: "error" }),
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  if (usage.status === "loading") {
    return (
      <div className="space-y-2.5 px-4 py-4 md:px-5" aria-busy="true" aria-label="Loading storage usage">
        <Skeleton className="h-7 w-24" />
        <Skeleton className="h-1.5 w-full" />
        <Skeleton className="h-3 w-32" />
      </div>
    );
  }

  if (usage.status === "error") {
    return (
      <div className="flex min-h-16 flex-wrap items-center justify-between gap-3 px-4 py-3.5 md:px-5">
        <p className="text-sm text-muted-foreground">Storage usage couldn&apos;t be loaded. Check your connection.</p>
        <Button
          variant="outline"
          className="h-11 gap-1.5 md:h-8"
          onClick={() => {
            setUsage({ status: "loading" });
            setAttempt((value) => value + 1);
          }}
        >
          <RotateCw aria-hidden />
          Retry
        </Button>
      </div>
    );
  }

  const used = formatBytes(usage.bytes);
  const total = formatBytes(STORAGE_QUOTA_BYTES);
  const filled = usageSegments(usage.bytes, STORAGE_QUOTA_BYTES, SEGMENTS);

  return (
    <div className="space-y-2.5 px-4 py-4 md:px-5">
      <div className="flex items-baseline justify-between gap-4">
        <p className="font-mono text-xl font-semibold tracking-tight tabular-nums">{used}</p>
        <p className="text-xs text-muted-foreground">
          of <span className="font-mono tabular-nums">{total}</span> for files
        </p>
      </div>
      <div className="flex gap-0.5" role="img" aria-label={`${used} of ${total} used`}>
        {Array.from({ length: SEGMENTS }, (_, index) => (
          <span key={index} className={cn("h-1.5 flex-1 rounded-xs", index < filled ? "bg-primary" : "bg-muted")} />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        <span className="font-mono tabular-nums">{items}</span> items ·{" "}
        <span className="font-mono tabular-nums">{usage.files}</span> files · sizes are of the original files
      </p>
    </div>
  );
}

export function DataSettings() {
  const vault = useVault();
  const session = useVaultSession();
  const engine = useSyncEngine();
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const close = (open: boolean) => !open && setOverlay(null);
  const lastBackupAt = vault.preferences.lastBackupAt;
  const backupAge = lastBackupAt ? -daysUntil(lastBackupAt, localDateIso(new Date())) : 0;
  const items = totalItems(vault);
  const erasable = items - vault.contacts.length;
  const files = vault.documents.reduce((sum, doc) => sum + doc.files.length, 0);
  const unlocked = session.status === "unlocked" && Boolean(session.userId);

  return (
    <>
      <SettingsGroup title="Backup & restore" description="Backups are encrypted on this device. Vault never sees what's inside.">
        <SettingRow
          label="Backup status"
          description={
            backupAge >= BACKUP_STALE_DAYS ? <span className="text-warning">Last backup {plural(backupAge, "day")} ago. Export a new one.</span> : "Your last export, on any device."
          }
        >
          <span className="text-right text-sm text-muted-foreground tabular-nums">
            {lastBackupAt ? formatDateTime(lastBackupAt) : "No backup yet"}
          </span>
        </SettingRow>
        <SettingRow label="Export backup" description="Download an encrypted .vaultbackup file with every item and file.">
          <Button variant="outline" className="h-11 gap-1.5 md:h-8" disabled={!unlocked} onClick={() => setOverlay("export")}>
            <Download aria-hidden />
            Export
          </Button>
        </SettingRow>
        <SettingRow label="Restore from backup" description="Bring items and files back from a .vaultbackup file.">
          <Button variant="outline" className="h-11 gap-1.5 md:h-8" disabled={!unlocked} onClick={() => setOverlay("restore")}>
            <Upload aria-hidden />
            Restore
          </Button>
        </SettingRow>
      </SettingsGroup>

      <p className="px-1 text-xs/5 text-muted-foreground">
        Vault doesn&apos;t keep copies of your backups. Store the file somewhere safe.
      </p>

      <OfflineSettings
        accountStorage={
          <SettingsGroup title="Account storage" description="Encrypted files stored with your account.">
            <StorageUsage items={items} />
          </SettingsGroup>
        }
        dangerRows={
          <>
            <SettingRow
              label="Erase vault data"
              description="Delete your vault items on all devices. Your profile, emails and numbers, account and master password stay."
            >
              <EraseDataButton items={erasable} files={files} onErase={vault.actions.eraseAll} />
            </SettingRow>
            <SettingRow label="Delete account" description="You can do this in Security.">
              <Button asChild variant="outline" className="h-11 md:h-8">
                <Link href="/settings/security#security-account">Open Security</Link>
              </Button>
            </SettingRow>
          </>
        }
      />

      {session.userId && (
        <>
          <BackupExportDialog open={overlay === "export"} onOpenChange={close} userId={session.userId} engine={engine} />
          <BackupRestoreDialog
            open={overlay === "restore"}
            onOpenChange={close}
            userId={session.userId}
            getVaultKey={session.getVaultKey}
            engine={engine}
          />
        </>
      )}
    </>
  );
}
