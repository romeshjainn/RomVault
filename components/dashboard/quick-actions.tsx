"use client";

import { useState } from "react";
import { ChevronRight, CloudOff, DatabaseBackup, KeyRound, LockOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { daysUntil, formatDate, plural } from "@/lib/format";
import { useToday } from "@/lib/use-today";
import { useVaultSession } from "@/lib/vault/session-provider";
import { useVault } from "@/lib/vault-store";
import { Switch } from "@/components/ui/switch";
import { ConfirmDeleteDialog } from "@/components/common/confirm-delete-dialog";
import { BACKUP_STALE_DAYS } from "@/components/dashboard/attention-items";
import { DashboardSection } from "@/components/dashboard/dashboard-section";
import { BackupExportDialog } from "@/components/settings/backup-export-dialog";
import { ChangeMasterPasswordDialog } from "@/components/settings/change-master-password-dialog";
import { useOfflineToggle } from "@/components/settings/use-offline-toggle";
import { useSyncEngine, useSyncStatus } from "@/components/settings/use-sync-engine";

type Overlay = "backup" | "master" | "stay-unlocked";

const tileClass = "flex h-full min-h-14 w-full gap-2 rounded-xl border bg-card p-2 text-left shadow-card outline-none transition-colors duration-150 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring";
const iconClass = "flex size-8 shrink-0 items-center justify-center rounded-lg bg-current/10 text-primary";

export function QuickActions({ className }: { className?: string }) {
  const session = useVaultSession();
  const { lastBackupAt } = useVault().preferences;
  const engine = useSyncEngine();
  const pending = useSyncStatus()?.pending ?? 0;
  const today = useToday();
  const offline = useOfflineToggle();
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const close = (open: boolean) => !open && setOverlay(null);
  const unlocked = session.status === "unlocked";
  const backupStale = lastBackupAt !== undefined && -daysUntil(lastBackupAt, today) >= BACKUP_STALE_DAYS;
  const offlineState = offline.enabled ? (pending > 0 ? `On, ${plural(pending, "change")} pending` : "On") : "Off";
  const canStayUnlocked = session.autoLockMinutes === 0 && !session.lockOnHide;

  function toggleStayUnlocked(next: boolean) {
    if (next) setOverlay("stay-unlocked");
    else session.setStayUnlocked(false);
  }

  return (
    <DashboardSection title="Quick actions" className={className}>
      <ul className="space-y-2">
        <li>
          <button type="button" disabled={!unlocked || !session.userId} onClick={() => setOverlay("backup")} className={`${tileClass} items-center gap-3 px-3 disabled:opacity-50`}>
            <span className={iconClass}>
              <DatabaseBackup className="size-4" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm leading-tight font-medium">Backup</span>
              <span className={cn("block text-xs leading-snug", backupStale ? "font-medium text-warning" : "text-muted-foreground")}>
                {lastBackupAt ? `Last backup ${formatDate(lastBackupAt)}` : "Not backed up yet"}
              </span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </li>
        <li>
          <button type="button" disabled={!unlocked} onClick={() => setOverlay("master")} className={`${tileClass} items-center gap-3 px-3 disabled:opacity-50`}>
            <span className={iconClass}>
              <KeyRound className="size-4" aria-hidden />
            </span>
            <span className="min-w-0 flex-1 text-sm leading-tight font-medium">Change master password</span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </li>
        <li className={`${tileClass} items-center gap-3 px-3`}>
          <span className={iconClass}>
            <CloudOff className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span id="offline-mode-label" className="block text-sm leading-tight font-medium">
              Offline mode
            </span>
            <span className="block text-xs leading-snug text-muted-foreground">{offline.reason ?? offlineState}</span>
          </span>
          <Switch
            aria-labelledby="offline-mode-label"
            checked={offline.enabled}
            disabled={!offline.canToggle || offline.busy}
            onCheckedChange={(checked) => void offline.toggle(checked)}
          />
        </li>
        <li className={`${tileClass} items-center gap-3 px-3`}>
          <span className={iconClass}>
            <LockOpen className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span id="stay-unlocked-label" className="block text-sm leading-tight font-medium">
              Stay unlocked
            </span>
            <span id="stay-unlocked-reason" className="block text-xs leading-snug text-muted-foreground">
              {session.stayUnlocked ? "On. " : "Off. "}
              {canStayUnlocked ? "Skip your password here." : "Also turns off auto-lock."}
            </span>
          </span>
          <Switch
            aria-labelledby="stay-unlocked-label"
            aria-describedby="stay-unlocked-reason"
            checked={session.stayUnlocked}
            disabled={!unlocked}
            onCheckedChange={toggleStayUnlocked}
          />
        </li>
      </ul>

      {session.userId && <BackupExportDialog open={overlay === "backup"} onOpenChange={close} userId={session.userId} engine={engine} />}
      <ChangeMasterPasswordDialog open={overlay === "master"} onOpenChange={close} />
      <ConfirmDeleteDialog
        open={overlay === "stay-unlocked"}
        onOpenChange={close}
        title="Stay unlocked after a restart?"
        description="Vault will open without your master password, even after you close and reopen it. Anyone using this device can see everything."
        confirmLabel="Stay unlocked"
        cancelLabel="Ask for my password"
        tone="default"
        onConfirm={() => {
          session.setStayUnlocked(true);
          setOverlay(null);
        }}
      />
    </DashboardSection>
  );
}
