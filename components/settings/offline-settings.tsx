"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { CloudOff, HardDrive, RefreshCw, Trash2, Wifi } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { plural } from "@/lib/format";
import { isServiceWorkerSupported } from "@/lib/pwa/register";
import { useInstallState } from "@/lib/pwa/install";
import { useOnlineStatus } from "@/lib/pwa/use-online-status";
import { isSessionEndedCode, syncErrorMessage } from "@/lib/sync/errors";
import { getOfflineCopy, getServerOfflineCopy, subscribeOfflineCopy } from "@/lib/sync/offline-copy";
import { estimateStorage, requestPersistentStorage, type StorageEstimateResult } from "@/lib/sync/storage";
import { useVaultSession } from "@/lib/vault/session-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { ConfirmDeleteDialog } from "@/components/common/confirm-delete-dialog";
import { InstallAppButton } from "@/components/offline/install-app-button";
import { OfflineFilesRow } from "@/components/offline/offline-files-row";
import { SettingRow } from "@/components/settings/setting-row";
import { SettingsGroup } from "@/components/settings/settings-group";
import { formatBytes } from "@/components/settings/settings-format";
import { useOfflineToggle } from "@/components/settings/use-offline-toggle";
import { useSyncEngine, useSyncStatus } from "@/components/settings/use-sync-engine";
import { OFFLINE_TONES as TONES, offlineReadiness, syncSummary } from "@/components/settings/offline-status";

type Busy = "persist" | "sync" | "clear" | "discard" | null;

type OfflineSettingsProps = {
  accountStorage?: React.ReactNode;
  dangerRows?: React.ReactNode;
};

export function OfflineSettings({ accountStorage, dangerRows }: OfflineSettingsProps) {
  const session = useVaultSession();
  const engine = useSyncEngine();
  const status = useSyncStatus();
  const online = useOnlineStatus();
  const installState = useInstallState();
  const copy = useSyncExternalStore(subscribeOfflineCopy, getOfflineCopy, getServerOfflineCopy);
  const [estimate, setEstimate] = useState<StorageEstimateResult | null | undefined>(undefined);
  const [busy, setBusy] = useState<Busy>(null);
  const [forceClear, setForceClear] = useState<number | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const userId = session.userId;

  const [estimateVersion, setEstimateVersion] = useState(0);
  const refreshEstimate = useCallback(() => setEstimateVersion((value) => value + 1), []);
  const offlineToggle = useOfflineToggle({ onSettled: refreshEstimate });
  const enabled = offlineToggle.enabled;
  const readiness = offlineReadiness(enabled, status, online, copy);
  const offlineReady = status?.offlineReady;

  useEffect(() => {
    let active = true;
    void estimateStorage().then((result) => active && setEstimate(result));
    return () => {
      active = false;
    };
  }, [estimateVersion, offlineReady]);

  async function persist() {
    setBusy("persist");
    const granted = await requestPersistentStorage();
    setBusy(null);
    refreshEstimate();
    if (granted) toast.success("Storage protected", { description: "Your browser won't clear Vault's data to free up space." });
    else toast.error("Your browser declined", { description: "It may still clear Vault's offline data when space is low." });
  }

  async function syncNow() {
    if (!engine) return;
    setBusy("sync");
    try {
      const result = await engine.syncNow();
      if (isSessionEndedCode(result.errorCode)) toast.error("Your session ended", { description: syncErrorMessage(result.errorCode!) });
      else if (result.state === "error") toast.error("Sync failed", { description: result.errorCode ? syncErrorMessage(result.errorCode) : undefined });
      else if (result.state === "offline") toast("You're offline", { description: "Changes will sync when you reconnect." });
      else toast.success("Vault is up to date");
    } catch {
      toast.error("Sync failed", { description: "Try again in a moment." });
    } finally {
      setBusy(null);
    }
  }

  async function discardFailed() {
    if (!engine) return;
    setBusy("discard");
    try {
      const count = await engine.discardFailedChanges();
      toast.success(count ? `${plural(count, "change")} discarded` : "Nothing to discard", {
        description: count ? "Those items are back to the version saved in your account." : undefined,
      });
    } catch {
      toast.error("Couldn't discard changes", { description: "Try again in a moment." });
    } finally {
      setBusy(null);
    }
  }

  async function clearLocal(force: boolean) {
    if (!engine) return;
    setBusy("clear");
    try {
      const result = await engine.clearLocal({ force });
      if (result.cleared) {
        toast.success("Local data cleared", { description: "Nothing was deleted from your account." });
        setForceClear(null);
      } else {
        setForceClear(result.pendingChanges);
      }
    } catch {
      toast.error("Couldn't clear local data", { description: "Try again in a moment." });
    } finally {
      setBusy(null);
      refreshEstimate();
    }
  }

  const pending = status?.pending ?? 0;
  const failed = status?.failed ?? 0;

  return (
    <>
      <SettingsGroup title="App">
        <SettingRow
          label="Install Vault"
          description={
            installState === "installed"
              ? "Vault is installed on this device."
              : installState === "available"
                ? "Add Vault to your home screen and open it like any other app."
                : "Open your browser's menu and choose Install app or Add to Home screen."
          }
        >
          {installState === "installed" ? (
            <Badge variant="outline" className={TONES.ready}>
              Installed
            </Badge>
          ) : (
            <InstallAppButton className="md:h-8" />
          )}
        </SettingRow>
      </SettingsGroup>

      <SettingsGroup title="Offline access" description="Applies only to this browser.">
        <div className="flex items-center gap-3 px-4 py-4 md:px-5">
          <span
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-xl bg-current/10",
              readiness.tone === "ready" ? "text-success" : "text-muted-foreground",
            )}
          >
            {online ? <Wifi className="size-5" aria-hidden /> : <CloudOff className="size-5" aria-hidden />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{online ? "Online" : "You're offline"}</p>
            <p className="mt-0.5 text-xs/5 text-muted-foreground">{readiness.description}</p>
          </div>
          <Badge variant="outline" className={cn("shrink-0", TONES[readiness.tone])}>
            {readiness.label}
          </Badge>
        </div>
        <SettingRow
          label="Use Vault offline"
          description="Keep an encrypted copy on this device so Vault opens without a connection."
        >
          <Switch
            aria-label="Use Vault offline"
            checked={enabled}
            disabled={!offlineToggle.canToggle}
            onCheckedChange={(checked) => void offlineToggle.toggle(checked)}
          />
        </SettingRow>
        {enabled && !isServiceWorkerSupported() && (
          <SettingRow label="App shell" description="This browser can't install Vault for offline use. Your data is saved, but pages need a connection to load." />
        )}
      </SettingsGroup>

      <SettingsGroup title="Sync" description="Your edits upload on their own. Tap Sync now to get changes from other devices.">
        <SettingRow label="Status" description={syncSummary(status, online)}>
          <Button variant="outline" className="h-11 gap-1.5 md:h-8" disabled={!engine || busy === "sync" || !online} onClick={() => void syncNow()}>
            <RefreshCw className={cn(busy === "sync" && "motion-safe:animate-spin")} aria-hidden />
            {busy === "sync" ? "Syncing…" : "Sync now"}
          </Button>
        </SettingRow>
        <SettingRow
          label="Pending changes"
          description={
            failed > 0
              ? `${plural(failed, "change")} couldn't be saved. Sync now to try again.`
              : pending > 0
                ? "Saved on this device and waiting to sync."
                : "Everything on this device is synced."
          }
        >
          <span className={cn("font-mono text-sm tabular-nums", failed > 0 ? "text-destructive" : "text-muted-foreground")}>
            {pending + failed}
          </span>
        </SettingRow>
        {failed > 0 && (
          <SettingRow
            label="Discard changes that can't sync"
            description={status?.errorCode ? syncErrorMessage(status.errorCode) : "The server rejected these changes."}
          >
            <Button
              variant="outline"
              className="h-11 gap-1.5 md:h-8"
              disabled={!engine || busy === "discard"}
              onClick={() => setConfirmDiscard(true)}
            >
              {busy === "discard" ? "Discarding…" : "Discard"}
            </Button>
          </SettingRow>
        )}
        {enabled && engine && userId && status?.offlineReady && (
          <OfflineFilesRow engine={engine} userId={userId} online={online} onChanged={refreshEstimate} />
        )}
      </SettingsGroup>

      <SettingsGroup title="Encrypted offline storage" description="Space used by Vault's encrypted copy on this device.">
        <div className="space-y-1 px-4 py-4 md:px-5">
          {estimate === undefined ? (
            <p className="text-sm text-muted-foreground">Checking storage…</p>
          ) : estimate === null ? (
            <p className="text-sm text-muted-foreground">This browser doesn&apos;t report how much storage Vault uses.</p>
          ) : (
            <>
              <p className="flex items-baseline gap-2">
                <HardDrive className="size-4 self-center text-muted-foreground" aria-hidden />
                <span className="font-mono text-xl font-semibold tracking-tight tabular-nums">{formatBytes(estimate.usageBytes)}</span>
                <span className="text-xs text-muted-foreground">
                  used of <span className="font-mono tabular-nums">{formatBytes(estimate.quotaBytes)}</span> available to this site
                </span>
              </p>
              <p className="text-xs text-muted-foreground">Includes cached app files. Your browser decides the limit.</p>
            </>
          )}
        </div>
        <SettingRow
          label="Keep data on this device"
          description={
            estimate?.persisted
              ? "Protected. Your browser won't clear Vault's data to free up space."
              : "Ask your browser not to clear Vault's offline data when space runs low."
          }
        >
          {estimate?.persisted ? (
            <Badge variant="outline" className={TONES.ready}>
              Protected
            </Badge>
          ) : (
            <Button variant="outline" className="h-11 md:h-8" disabled={busy === "persist" || !estimate} onClick={() => void persist()}>
              {busy === "persist" ? "Asking…" : "Request"}
            </Button>
          )}
        </SettingRow>
      </SettingsGroup>

      {accountStorage}

      <SettingsGroup title="Danger zone" tone="destructive">
        <SettingRow
          label="Clear local data"
          description="Remove the encrypted copy and cached files from this browser. Your vault in the cloud isn't touched."
        >
          <Button variant="destructive" className="h-11 gap-1.5 md:h-8" disabled={!engine || busy === "clear"} onClick={() => setConfirmClear(true)}>
            <Trash2 aria-hidden />
            {busy === "clear" ? "Clearing…" : "Clear"}
          </Button>
        </SettingRow>
        {dangerRows}
      </SettingsGroup>

      <ConfirmDeleteDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title="Clear local data?"
        description="Pending changes are synced first. Vault then removes its encrypted copy from this browser and downloads it again when needed. Nothing is deleted from your account."
        confirmLabel="Clear local data"
        onConfirm={() => void clearLocal(false)}
      />
      <ConfirmDeleteDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        title="Discard changes that can't sync?"
        description={`${plural(failed, "change")} on this device can't be saved to your account. Discarding returns those items to the version in your account.`}
        confirmLabel="Discard changes"
        onConfirm={() => void discardFailed()}
      />
      <ConfirmDeleteDialog
        open={forceClear !== null}
        onOpenChange={(open) => !open && setForceClear(null)}
        title="Discard unsynced changes?"
        description={`${plural(forceClear ?? 0, "change")} on this device haven't reached the cloud yet. Clearing now loses them for good. Connect and sync first to keep them.`}
        confirmLabel="Discard and clear"
        onConfirm={() => void clearLocal(true)}
      />
    </>
  );
}
