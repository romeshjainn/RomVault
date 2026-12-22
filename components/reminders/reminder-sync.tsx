"use client";

import { useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { onReminderTap, remindersSupported, syncNotifications } from "@/lib/reminders/native";
import { CARD_BILL_SOURCE, RENEWAL_SOURCE, planCardReminders, planRenewalReminders } from "@/lib/reminders/plan";
import { readCardReminders } from "@/lib/reminders/settings";
import { useReminderPermission } from "@/lib/reminders/use-reminder-permission";
import { useVault, useVaultSync } from "@/lib/vault-store";

const SYNC_DELAY_MS = 400;
const RENEWAL_CHANNEL = { id: "renewal-reminders", name: "Renewal reminders", description: "Documents and vehicle papers that expire soon" };

export function ReminderSync() {
  const router = useRouter();
  const { creditCards, documents, vehicles, preferences } = useVault();
  const { phase, undecryptable, sessionEnded } = useVaultSync();
  const { permission } = useReminderPermission();
  const settings = useMemo(() => readCardReminders(preferences.cardReminders), [preferences.cardReminders]);
  const flush = useRef<() => void>(() => undefined);
  const showAmounts = !preferences.maskByDefault;
  const ready = phase === "ready" && !sessionEnded;

  useEffect(() => {
    if (!ready || !remindersSupported()) return;
    const sync = () => {
      clearTimeout(timer);
      const plan = planCardReminders(creditCards, { settings, showAmounts });
      void syncNotifications({ source: CARD_BILL_SOURCE, ...plan, prune: undecryptable === 0 }).catch(() => undefined);
      const renewals = planRenewalReminders(documents, vehicles, { hour: settings.hour });
      void syncNotifications({ source: RENEWAL_SOURCE, ...renewals, prune: undecryptable === 0, channel: RENEWAL_CHANNEL }).catch(() => undefined);
    };
    const timer = setTimeout(sync, SYNC_DELAY_MS);
    flush.current = sync;
    return () => {
      clearTimeout(timer);
      flush.current = () => undefined;
    };
  }, [ready, creditCards, documents, vehicles, settings, showAmounts, undecryptable, permission]);

  useEffect(() => {
    if (!remindersSupported()) return;
    const onVisibility = () => flush.current();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    if (!ready) return;
    return onReminderTap((path) => router.push(path));
  }, [ready, router]);

  return null;
}
