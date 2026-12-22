"use client";

import Link from "next/link";
import { readCardReminders, reminderDayLabel, reminderHourLabel } from "@/lib/reminders/settings";
import { useVault } from "@/lib/vault-store";

export function ReminderNote() {
  const { preferences } = useVault();
  const { enabled, days, hour } = readCardReminders(preferences.cardReminders);
  const summary = enabled && days.length > 0 ? `${days.map((day) => reminderDayLabel(day).toLowerCase()).join(", ")} at ${reminderHourLabel(hour)}` : "off";

  return (
    <p className="flex flex-wrap items-center gap-x-2 px-1 text-xs text-muted-foreground">
      Bill reminders: {summary}
      <Link
        href="/settings/reminders"
        className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-4 md:min-h-0"
      >
        Change
      </Link>
    </p>
  );
}
