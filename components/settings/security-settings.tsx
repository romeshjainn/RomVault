"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { useVaultSession } from "@/lib/vault/session-provider";
import { Button } from "@/components/ui/button";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { DeleteAccountDialog } from "@/components/account/delete-account-dialog";
import { DevicesList } from "@/components/account/devices-list";
import { SecurityActivity } from "@/components/account/security-activity";
import { SessionsPanel } from "@/components/account/sessions-panel";
import { useSecurityOverview } from "@/components/account/use-security-overview";
import { MasterPasswordSection } from "@/components/settings/master-password-section";
import { RemoteRecoverySection } from "@/components/settings/remote-recovery-section";
import { SecurityGroup, SecurityIndex } from "@/components/settings/security-groups";
import { SettingRow } from "@/components/settings/setting-row";
import { SettingsGroup } from "@/components/settings/settings-group";
import { SmsSettings } from "@/components/settings/sms-settings";
import { useSyncEngine } from "@/components/settings/use-sync-engine";
import { VaultPreferences } from "@/components/settings/vault-preferences";
import { WidgetSettings } from "@/components/widgets/widget-settings";

type Overlay = "delete";

function SessionsAndActivity({ userId, engine, lock }: { userId: string; engine: ReturnType<typeof useSyncEngine>; lock: () => void }) {
  const { state, refresh, retry, refreshing } = useSecurityOverview();
  return (
    <>
      <SettingsGroup title="Where you're signed in" description="Sign out anything you don't recognise.">
        <SessionsPanel overview={state} refreshing={refreshing} onRefresh={refresh} onRetry={retry} userId={userId} engine={engine} lock={lock} />
      </SettingsGroup>
      <SettingsGroup title="Device history" description="Devices that have opened your vault.">
        <DevicesList userId={userId} />
      </SettingsGroup>
      <SettingsGroup title="Recent security activity" description="The last 20 sign-ins, sign-outs and security changes. Locations are approximate.">
        <SecurityActivity overview={state} onRetry={retry} />
      </SettingsGroup>
    </>
  );
}

export function SecuritySettings() {
  const session = useVaultSession();
  const engine = useSyncEngine();
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const close = (open: boolean) => !open && setOverlay(null);
  const lockAndWipe = () => void session.lockAndWipe().catch(() => undefined);

  return (
    <>
      <SecurityIndex />

      <SecurityGroup id="security-unlock">
        <MasterPasswordSection />
        <RemoteRecoverySection />
      </SecurityGroup>

      <SecurityGroup id="security-privacy">
        <VaultPreferences />
        <WidgetSettings />
        <SmsSettings />
      </SecurityGroup>

      <SecurityGroup id="security-devices">
        {session.userId && <SessionsAndActivity userId={session.userId} engine={engine} lock={lockAndWipe} />}
      </SecurityGroup>

      <SecurityGroup id="security-account">
        <SettingsGroup title="This device">
          <SettingRow label="Sign out" description="Locks Vault and signs you out on this device only.">
            <SignOutButton engine={engine} />
          </SettingRow>
        </SettingsGroup>

        <SettingsGroup title="Danger zone" tone="destructive">
          <SettingRow label="Delete account" description="Permanently delete your account, vault, files and share links.">
            <Button variant="destructive" className="h-11 gap-1.5 md:h-8" disabled={!session.userId} onClick={() => setOverlay("delete")}>
              <Trash2 aria-hidden />
              Delete account
            </Button>
          </SettingRow>
        </SettingsGroup>
      </SecurityGroup>

      {session.userId && (
        <DeleteAccountDialog open={overlay === "delete"} onOpenChange={close} userId={session.userId} engine={engine} lock={lockAndWipe} />
      )}
    </>
  );
}
