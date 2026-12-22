import { BellRing, DatabaseBackup, Info, LockKeyhole, SunMoon, UserRound } from "lucide-react";
import type { SettingsSectionMeta } from "@/lib/types";

export const settingsGroups = ["Account", "Preferences", "Data"];

export const settingsSections: SettingsSectionMeta[] = [
  { id: "profile", label: "Profile", description: "Your personal details.", icon: UserRound, tint: "text-primary", group: "Account" },
  { id: "security", label: "Security", description: "Master password, app lock, privacy and devices.", icon: LockKeyhole, tint: "text-primary", group: "Account" },
  { id: "reminders", label: "Card bill reminders", description: "Alerts before a credit card bill is due.", icon: BellRing, tint: "text-primary", group: "Preferences" },
  { id: "appearance", label: "Appearance", description: "Light, dark or match your device.", icon: SunMoon, tint: "text-primary", group: "Preferences" },
  { id: "data", label: "Data & offline", description: "Backups, offline access, sync and storage.", icon: DatabaseBackup, tint: "text-primary", group: "Data" },
  { id: "about", label: "About", description: "Version, updates and advanced details.", icon: Info, tint: "text-primary", group: "Data" },
];

const movedSections: Record<string, string> = { vault: "security", offline: "data" };

export function movedSettingsSection(id: string): string | undefined {
  return Object.hasOwn(movedSections, id) ? movedSections[id] : undefined;
}

export function findSettingsSection(id: string) {
  return settingsSections.find((section) => section.id === id);
}
