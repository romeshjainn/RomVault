"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { listenForWidgetTaps } from "@/lib/native/widget-links";
import { isNativeAndroid } from "@/lib/sms/native";
import { useToday } from "@/lib/use-today";
import { useVault, useVaultSync } from "@/lib/vault-store";
import { syncWidgets } from "@/lib/widgets/native";

const SYNC_DELAY_MS = 400;

export function WidgetSync() {
  const router = useRouter();
  const { bankAccounts, creditCards, preferences } = useVault();
  const { phase, sessionEnded } = useVaultSync();
  const today = useToday();
  const { maskByDefault } = preferences;
  const ready = phase === "ready" && !sessionEnded;

  useEffect(() => {
    if (!ready || !isNativeAndroid()) return;
    const sync = () => void syncWidgets({ bankAccounts, creditCards, maskByDefault, today }).catch(() => undefined);
    const onVisibility = () => {
      if (document.visibilityState === "visible") sync();
    };
    const timer = setTimeout(sync, SYNC_DELAY_MS);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [ready, bankAccounts, creditCards, maskByDefault, today]);

  useEffect(() => {
    if (!ready || !isNativeAndroid()) return;
    let disposed = false;
    let stop: (() => void) | undefined;
    void listenForWidgetTaps((path) => router.push(path))
      .then((cleanup) => {
        if (disposed) cleanup();
        else stop = cleanup;
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
      stop?.();
    };
  }, [ready, router]);

  return null;
}
