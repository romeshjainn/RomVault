import { CalendarClock, Car, CreditCard, DatabaseBackup, FileText, KeyRound, ShieldAlert, type LucideIcon } from "lucide-react";
import type { Reminder } from "@/lib/types";
import type { ExpiringItem } from "@/lib/selectors";
import { billUrgency, daysLeftLabel, type CardBill } from "@/lib/card-bills";
import { reminderDate, reminderHref } from "@/lib/important-dates";
import { daysUntil, localDateIso, plural, relativeDay } from "@/lib/format";

export type AttentionTone = "destructive" | "warning" | "neutral";

export type AttentionItem = {
  key: string;
  title: string;
  detail: string;
  amount?: number;
  href: string;
  icon: LucideIcon;
  tint: string;
  tone: AttentionTone;
  days: number;
};

export type AttentionInput = {
  bills: CardBill[];
  reminders: Reminder[];
  expiring: ExpiringItem[];
  atRiskPasswords: number;
  hasRecoveryKey?: boolean;
  lastBackupAt?: string;
  totalItems: number;
  now: Date;
};

export const ATTENTION_WINDOW_DAYS = 7;
export const ATTENTION_LIMIT = 5;
export const BACKUP_STALE_DAYS = 30;
export const BACKUP_NUDGE_ITEMS = 20;

const TONE_RANK: Record<AttentionTone, number> = { destructive: 0, warning: 1, neutral: 2 };
const UNDATED = Number.MAX_SAFE_INTEGER;

function toneForDays(days: number): AttentionTone {
  if (days < 0) return "destructive";
  return days <= ATTENTION_WINDOW_DAYS ? "warning" : "neutral";
}

function expiringTint(item: ExpiringItem) {
  if (item.icon === Car) return "text-cat-vehicle";
  if (item.icon === FileText) return "text-cat-document";
  return "text-cat-card";
}

export function isAttentionBill(bill: CardBill) {
  return bill.daysLeft !== undefined && bill.daysLeft <= ATTENTION_WINDOW_DAYS;
}

function billItem(bill: CardBill): AttentionItem {
  const { card } = bill;
  const days = bill.daysLeft ?? UNDATED;
  return {
    key: `bill-${bill.key}`,
    title: card.nickname || card.bankName,
    detail: daysLeftLabel(bill),
    amount: bill.amount,
    href: `/credit-cards?id=${encodeURIComponent(card.id)}`,
    icon: CreditCard,
    tint: "text-cat-card",
    tone: billUrgency(bill) === "overdue" ? "destructive" : "warning",
    days,
  };
}

function reminderItem(reminder: Reminder, now: Date): AttentionItem {
  const days = daysUntil(reminderDate(reminder, now), localDateIso(now));
  return {
    key: `reminder-${reminder.id}`,
    title: reminder.title,
    detail: relativeDay(days),
    amount: reminder.bill?.amount,
    href: reminderHref(reminder.id),
    icon: CalendarClock,
    tint: "text-cat-bill",
    tone: toneForDays(days),
    days,
  };
}

function expiringItem(item: ExpiringItem): AttentionItem {
  return {
    key: `expiry-${item.id}`,
    title: item.title,
    detail: item.status.label,
    href: item.href,
    icon: item.icon,
    tint: expiringTint(item),
    tone: toneForDays(item.status.days),
    days: item.status.days,
  };
}

function backupItem(lastBackupAt: string | undefined, totalItems: number, now: Date): AttentionItem | null {
  const base = { key: "backup", href: "/settings/data", icon: DatabaseBackup, tint: "text-primary", tone: "neutral" as const, days: UNDATED };
  if (!lastBackupAt) return totalItems >= BACKUP_NUDGE_ITEMS ? { ...base, title: "No backup yet", detail: "Download an encrypted backup" } : null;
  const age = -daysUntil(lastBackupAt, localDateIso(now));
  if (!Number.isFinite(age) || age < BACKUP_STALE_DAYS) return null;
  return { ...base, title: `Last backup ${plural(age, "day")} ago`, detail: "Back up again" };
}

export function getAttentionItems(input: AttentionInput): AttentionItem[] {
  const items: AttentionItem[] = [
    ...input.bills.filter(isAttentionBill).map(billItem),
    ...input.reminders.filter((reminder) => !reminder.salary).map((reminder) => reminderItem(reminder, input.now)),
    ...input.expiring.map(expiringItem),
  ];
  if (input.hasRecoveryKey === false) {
    items.push({
      key: "recovery-key",
      title: "Create a recovery key",
      detail: "Without one you could lose access",
      href: "/settings/security",
      icon: ShieldAlert,
      tint: "text-primary",
      tone: "neutral",
      days: UNDATED,
    });
  }
  if (input.atRiskPasswords > 0) {
    items.push({
      key: "passwords",
      title: plural(input.atRiskPasswords, "weak or reused password"),
      detail: "Change them",
      href: "/passwords?filter=attention",
      icon: KeyRound,
      tint: "text-cat-password",
      tone: "neutral",
      days: UNDATED,
    });
  }
  const backup = backupItem(input.lastBackupAt, input.totalItems, input.now);
  if (backup) items.push(backup);

  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => TONE_RANK[a.item.tone] - TONE_RANK[b.item.tone] || a.item.days - b.item.days || a.index - b.index)
    .map(({ item }) => item);
}
