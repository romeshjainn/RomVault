import { CalendarClock, HandCoins, ReceiptText, type LucideIcon } from "lucide-react";
import type { VaultState } from "@/lib/vault-store";
import { formatDate } from "@/lib/format";
import { reminderHref, reminderWhen } from "@/lib/important-dates";
import { addKinds } from "@/lib/money";
import { navItemByHref } from "@/lib/nav";
import { shareHeading, shareRecipient, shareStatus } from "@/lib/shares";
import { shareSubjects } from "@/components/shared/share-subjects";
import type { SearchField } from "@/components/layout/vault-search";

export type ExtraCollection = "holdings" | "debts" | "shares" | "reminders";

export type ExtraItem = {
  key: string;
  title: string;
  subtitle: string;
  href: string;
  icon: LucideIcon;
  tint: string;
  fields: SearchField[];
};

export type ExtraGroup = { collection: ExtraCollection; heading: string; items: ExtraItem[] };

const SHARE_STATUS = { active: "Active link", expired: "Expired link", revoked: "Link turned off" } as const;

function amountField(amount: number | undefined): SearchField {
  return { text: amount === undefined ? undefined : String(amount), weight: 2, label: "Amount", amount };
}

function noteField(note: string | undefined): SearchField {
  return { text: note, weight: 2, label: "Note", snippet: true, private: true };
}

function holdingItems(state: VaultState): ExtraItem[] {
  return (state.holdings ?? []).map((holding) => {
    const kind = addKinds[holding.kind];
    return {
      key: `holdings:${holding.id}`,
      title: holding.name || kind.label,
      subtitle: kind.label,
      href: "/money",
      icon: kind.icon,
      tint: kind.tint,
      fields: [
        { text: holding.pf?.employer, weight: 4, label: "Employer", snippet: true },
        { text: holding.pf?.uan, weight: 3, label: "UAN", private: true, compact: true },
        amountField(holding.amount),
      ],
    };
  });
}

function debtItems(state: VaultState): ExtraItem[] {
  return (state.debts ?? []).map((debt) => {
    const direction = debt.direction === "i-owe" ? "You owe" : "Owes you";
    return {
      key: `debts:${debt.id}`,
      title: debt.counterparty,
      subtitle: [direction, debt.settledAt ? "settled" : debt.dueDate && `due ${formatDate(debt.dueDate)}`].filter(Boolean).join(" · "),
      href: "/money#money-owed",
      icon: HandCoins,
      tint: navItemByHref("/money").tint,
      fields: [noteField(debt.note), amountField(debt.amount)],
    };
  });
}

function shareItems(state: VaultState): ExtraItem[] {
  const { icon, tint } = navItemByHref("/shared");
  return (state.shares ?? []).map((share) => {
    const documents = shareSubjects(state, share).documents;
    return {
      key: `shares:${share.id}`,
      title: shareHeading(documents).title,
      subtitle: [SHARE_STATUS[shareStatus(share)], shareRecipient(share.link)].join(" · "),
      href: `/shared?id=${encodeURIComponent(share.id)}`,
      icon,
      tint,
      fields: documents.map((doc) => ({ text: doc.title, weight: 6, label: "Shared document", snippet: true })),
    };
  });
}

function reminderItems(state: VaultState): ExtraItem[] {
  return (state.reminders ?? []).map((reminder) => ({
    key: `reminders:${reminder.id}`,
    title: reminder.title,
    subtitle: reminderWhen(reminder),
    href: reminderHref(reminder.id),
    icon: reminder.bill ? ReceiptText : CalendarClock,
    tint: "text-cat-bill",
    fields: [noteField(reminder.note), amountField(reminder.bill?.amount)],
  }));
}

export function extraSearchItems(state: VaultState): ExtraGroup[] {
  return [
    { collection: "reminders", heading: "Bills & dates", items: reminderItems(state) },
    { collection: "holdings", heading: "Money", items: holdingItems(state) },
    { collection: "debts", heading: "Money owed", items: debtItems(state) },
    { collection: "shares", heading: "Shared links", items: shareItems(state) },
  ];
}
