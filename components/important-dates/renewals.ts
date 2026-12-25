import { Smartphone } from "lucide-react";
import type { VaultState } from "@/lib/vault-store";
import { getExpiringItems, type ExpiringItem } from "@/lib/selectors";
import { getExpiryStatus } from "@/lib/format";
import { reminderHref } from "@/lib/important-dates";

export const RENEWAL_WINDOW_DAYS = 365;

export function upcomingRenewals(state: VaultState): ExpiringItem[] {
  const documents = state.documents.map((document) => ({ ...document, reminderDays: undefined }));
  const recharges = state.reminders.flatMap((reminder): ExpiringItem[] => {
    if (!reminder.recharge || reminder.completedAt) return [];
    const date = reminder.recharge.validUntil;
    const status = getExpiryStatus(date);
    if (!status) return [];
    return [{ id: reminder.id, title: reminder.title, subtitle: reminder.recharge.provider || "Recharge", date, href: reminderHref(reminder.id), icon: Smartphone, status }];
  });
  return [...getExpiringItems({ ...state, documents }, RENEWAL_WINDOW_DAYS), ...recharges]
    .filter(({ status }) => status.days >= 0 && status.days <= RENEWAL_WINDOW_DAYS)
    .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}
