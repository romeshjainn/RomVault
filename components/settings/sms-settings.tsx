"use client";

import { useSmsSync } from "@/components/money/sms-sync-provider";
import { SettingRow } from "@/components/settings/setting-row";
import { SettingsGroup } from "@/components/settings/settings-group";
import { Button } from "@/components/ui/button";

const DESCRIPTIONS = {
  granted: "On. Vault reads bank messages on this phone to update balances. OTPs are skipped.",
  prompt: "Off. Turn it on to update balances from bank messages. They stay on this phone and OTPs are skipped.",
  denied: "Off. Allow SMS for Vault in Android settings to update balances from bank messages.",
};

export function SmsSettings() {
  const sms = useSmsSync();
  if (!sms?.permission) return null;
  const { permission, error, running, enable, openSettings } = sms;

  return (
    <SettingsGroup title="Bank SMS">
      <SettingRow label="SMS access" description={DESCRIPTIONS[permission]}>
        <Button variant="outline" className="h-11 md:h-8" onClick={permission === "prompt" ? enable : openSettings}>
          {permission === "prompt" ? "Turn on" : "Manage in Android settings"}
        </Button>
      </SettingRow>
      {error && !running && (
        <p role="alert" className="px-4 py-3 text-xs text-destructive md:px-5">
          {error}
        </p>
      )}
    </SettingsGroup>
  );
}
