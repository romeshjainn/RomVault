"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { todayIso } from "@/lib/format";
import { useVault } from "@/lib/vault-store";
import { getWidgetStatus, setWidgetOptions, syncWidgets, type WidgetOptions } from "@/lib/widgets/native";
import { SettingRow } from "@/components/settings/setting-row";
import { SettingsGroup } from "@/components/settings/settings-group";
import { Switch } from "@/components/ui/switch";

export function WidgetSettings() {
  const { bankAccounts, creditCards, preferences } = useVault();
  const [options, setOptions] = useState<WidgetOptions | null>(null);
  const [pending, setPending] = useState(false);
  const { maskByDefault } = preferences;

  useEffect(() => {
    let live = true;
    void getWidgetStatus()
      .then((status) => live && setOptions(status))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  if (!options) return null;

  async function change(next: WidgetOptions) {
    setPending(true);
    try {
      const saved = await setWidgetOptions(next);
      if (!saved) return;
      setOptions(saved);
      await syncWidgets({ bankAccounts, creditCards, maskByDefault, today: todayIso() });
    } catch {
      toast.error("Couldn't update the widgets. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <SettingsGroup
      title="Home-screen widgets"
      description="Show a bank balance or a card's dues on this phone's home screen. To add one, press and hold the home screen and choose Widgets."
    >
      <SettingRow
        label="Allow widgets"
        description="Keeps names, banks, last 4 digits and card due dates on this phone, readable without unlocking."
      >
        <Switch
          aria-label="Allow widgets"
          checked={options.enabled}
          disabled={pending}
          onCheckedChange={(enabled) => void change({ enabled, showAmounts: false })}
        />
      </SettingRow>
      {options.enabled && (
        <SettingRow
          label="Show amounts on home screen"
          description={
            maskByDefault
              ? "Privacy mode is on, so amounts stay hidden."
              : "Anyone who sees your home screen can read them."
          }
        >
          <Switch
            aria-label="Show amounts on home screen"
            checked={options.showAmounts && !maskByDefault}
            disabled={pending || maskByDefault}
            onCheckedChange={(showAmounts) => void change({ enabled: true, showAmounts })}
          />
        </SettingRow>
      )}
      <details className="px-4 text-xs/5 text-muted-foreground md:px-5">
        <summary className="flex min-h-11 w-fit cursor-pointer items-center rounded-md font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Learn more
        </summary>
        <ul className="list-disc space-y-1 pb-3.5 pl-4">
          <li>Turning widgets off or signing out here deletes what they keep.</li>
          <li>If you sign this phone out from another device, open Vault on it once to delete it.</li>
          <li>If you show amounts, the amounts in your widgets are also readable without unlocking.</li>
        </ul>
      </details>
    </SettingsGroup>
  );
}
