"use client";

import { Download } from "lucide-react";
import { useUpdates } from "@/lib/ota/use-updates";
import { Button } from "@/components/ui/button";
import { SettingRow } from "@/components/settings/setting-row";
import { SettingsGroup } from "@/components/settings/settings-group";

export const LATEST_APK_URL = "/downloads/rom-vault.apk";

export function AndroidAppSettings() {
  const updates = useUpdates();
  if (!updates || updates.isNative) return null;

  return (
    <SettingsGroup title="Android app">
      <SettingRow label="Get the Android app" description="Downloads the installer for your phone.">
        <Button asChild variant="outline" className="h-11 gap-1.5 md:h-8">
          <a href={LATEST_APK_URL} download="rom-vault.apk">
            <Download aria-hidden />
            Download APK
          </a>
        </Button>
      </SettingRow>
    </SettingsGroup>
  );
}
