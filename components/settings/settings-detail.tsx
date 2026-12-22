import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SettingsSectionMeta } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { AdvancedSection } from "@/components/about/advanced-section";
import { AndroidAppSettings } from "@/components/settings/android-app-settings";
import { AppUpdate } from "@/components/settings/app-update";
import { DataSettings } from "@/components/settings/data-settings";
import { ProfileDetails } from "@/components/settings/profile-details";
import { ReminderSettings } from "@/components/settings/reminder-settings";
import { SettingRow } from "@/components/settings/setting-row";
import { SecuritySettings } from "@/components/settings/security-settings";
import { SettingsGroup } from "@/components/settings/settings-group";
import { ThemePicker } from "@/components/settings/theme-picker";

const mono = "font-mono text-sm text-muted-foreground tabular-nums";

const credits = [
  { name: "Next.js", role: "Framework" },
  { name: "Supabase", role: "Database & auth" },
  { name: "shadcn/ui", role: "Components" },
  { name: "Lucide", role: "Icons" },
  { name: "Manrope", role: "Typeface" },
  { name: "hash-wasm", role: "Argon2id" },
];

function renderContent(id: string) {
  switch (id) {
    case "profile":
      return <ProfileDetails />;
    case "security":
      return <SecuritySettings />;
    case "reminders":
      return <ReminderSettings />;
    case "appearance":
      return (
        <SettingsGroup title="Theme" description="Choose a look, or follow your device setting.">
          <ThemePicker />
        </SettingsGroup>
      );
    case "data":
      return <DataSettings />;
    case "about":
      return (
        <>
          <AppUpdate />
          <AndroidAppSettings />
          <AdvancedSection>
            <SettingsGroup title="Technical details">
              <SettingRow label="Encryption" description="Argon2id key derivation, AES-256-GCM for every item and file.">
                <span className={mono}>v1</span>
              </SettingRow>
              <div className="px-4 py-3.5 md:px-5">
                <p className="text-xs font-medium text-muted-foreground">Built with</p>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {credits.map((credit) => (
                    <li key={credit.name} className="rounded-md border bg-subtle px-2 py-1 text-xs">
                      <span className="font-medium">{credit.name}</span>{" "}
                      <span className="text-muted-foreground">· {credit.role}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </SettingsGroup>
          </AdvancedSection>
        </>
      );
    default:
      return null;
  }
}

type SettingsDetailProps = {
  section: SettingsSectionMeta;
  className?: string;
};

export function SettingsDetail({ section, className }: SettingsDetailProps) {
  const Icon = section.icon;

  return (
    <div className={cn("space-y-3 md:space-y-4", className)}>
      <header className="flex items-start gap-2 lg:items-center lg:gap-3.5">
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="-mt-2 -ml-2.5 size-11 shrink-0 text-muted-foreground hover:text-foreground lg:hidden"
        >
          <Link href="/settings" replace aria-label="Back to settings">
            <ArrowLeft className="size-5" aria-hidden />
          </Link>
        </Button>
        <span
          className={cn("hidden size-10 shrink-0 items-center justify-center rounded-xl bg-current/10 lg:flex", section.tint)}
        >
          <Icon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold tracking-tight md:text-lg">{section.label}</h2>
          <p className="truncate text-sm text-muted-foreground">{section.description}</p>
        </div>
      </header>
      {renderContent(section.id)}
    </div>
  );
}
