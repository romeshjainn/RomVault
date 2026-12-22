"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { runningBuild } from "@/lib/ota/build-info";
import { restartToUpdate } from "@/lib/ota/updater";
import { watchWebUpdates } from "@/lib/ota/web-updates";
import { OTA_SHELL_URLS } from "@/lib/ota/shell-urls";
import {
  applyUpdate,
  clearPwaCaches,
  clearShellCaches,
  isServiceWorkerSupported,
  registerServiceWorker,
  unregisterServiceWorkers,
  warmAppShellAndWait,
  watchForUpdates,
} from "@/lib/pwa/register";
import { isNativeAndroid } from "@/lib/sms/native";
import { getOfflineEnabled, subscribeOfflineEnabled } from "@/lib/sync/offline-flag";

const UPDATE_TOAST_ID = "vault-app-update";
export const WARMED_KEY = "vault:pwa-warmed";
const DEFAULT_WARM_URLS = OTA_SHELL_URLS;

type PwaControllerProps = {
  warmUrls?: readonly string[];
  warm?: boolean;
  enabledInDevelopment?: boolean;
};

function currentBuild(): string {
  return runningBuild?.id ?? "dev";
}

function needsWarming(): boolean {
  try {
    return window.localStorage.getItem(WARMED_KEY) !== currentBuild();
  } catch {
    return true;
  }
}

function markWarmed() {
  try {
    window.localStorage.setItem(WARMED_KEY, currentBuild());
  } catch {}
}

function forgetWarmed() {
  try {
    window.localStorage.removeItem(WARMED_KEY);
  } catch {}
}

function showUpdateToast(reload: () => void) {
  if (isNativeAndroid()) return;
  toast("Update available", {
    id: UPDATE_TOAST_ID,
    description: "Reload to use the latest version. You'll unlock your vault again.",
    duration: Number.POSITIVE_INFINITY,
    action: { label: "Reload", onClick: reload },
  });
}

export function PwaController({ warmUrls = DEFAULT_WARM_URLS, warm = true, enabledInDevelopment = false }: PwaControllerProps) {
  useEffect(() => {
    if (!isServiceWorkerSupported()) return;
    const localHost = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
    const allowed = enabledInDevelopment || (process.env.NODE_ENV === "production" && !localHost);
    let disposed = false;
    let stopWatching: (() => void) | null = null;
    let queue: Promise<void> = Promise.resolve();
    let shellEnabled = false;
    let ready: ServiceWorkerRegistration | null = null;
    let warmRun = 0;
    let warming = false;

    const warmShell = async () => {
      if (disposed || !ready || !shellEnabled || !warm || warming || navigator.onLine === false || !needsWarming()) return;
      const run = ++warmRun;
      warming = true;
      const result = await warmAppShellAndWait(ready, warmUrls);
      if (run !== warmRun) return;
      warming = false;
      if (!disposed && shellEnabled && result?.failed === 0) markWarmed();
    };

    const onOnline = () => void warmShell();

    const apply = (enabled: boolean) => {
      queue = queue.then(async () => {
        if (disposed) return;
        shellEnabled = enabled;
        if (!enabled) {
          warmRun += 1;
          warming = false;
        }
        stopWatching?.();
        stopWatching = null;
        if (!allowed) {
          await unregisterServiceWorkers();
          await clearPwaCaches();
          return;
        }
        if (!enabled) {
          forgetWarmed();
          await clearShellCaches();
        }
        const registration = await registerServiceWorker();
        if (!registration || disposed) return;
        stopWatching = watchForUpdates(registration, (worker) => showUpdateToast(() => applyUpdate(worker)));
        await navigator.serviceWorker.ready;
        if (disposed) return;
        ready = registration;
        if (enabled) void warmShell();
      });
    };

    apply(getOfflineEnabled());
    const unsubscribe = subscribeOfflineEnabled(apply);
    window.addEventListener("online", onOnline);
    return () => {
      disposed = true;
      window.removeEventListener("online", onOnline);
      unsubscribe();
      stopWatching?.();
    };
  }, [warmUrls, warm, enabledInDevelopment]);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    return watchWebUpdates(() => showUpdateToast(() => void restartToUpdate()));
  }, []);

  return null;
}
