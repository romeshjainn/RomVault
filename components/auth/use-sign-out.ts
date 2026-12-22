"use client";

import { useCallback } from "react";
import { toast } from "sonner";
import { signOut } from "@/app/(auth)/actions";
import { isNavigationError } from "@/lib/auth/safe-action";
import { markSigningOut } from "@/lib/auth/session-signal";
import { createClient } from "@/lib/supabase/client";
import { clearLocalDataOnSignOut } from "@/lib/sync/sign-out-cleanup";
import type { SyncEngine } from "@/lib/sync/engine";
import { useVaultSession } from "@/lib/vault/session-provider";

function showFailure() {
  toast.error("Couldn't sign out", {
    description:
      navigator.onLine === false
        ? "Signing out needs a connection. To remove your vault from this device now, open Settings, then Security, then Sign out."
        : "Check your connection and try again.",
  });
}

export function useSignOut(engine: Pick<SyncEngine, "stop"> | null) {
  const { userId, lock, lockAndWipe } = useVaultSession();

  return useCallback(async () => {
    if (navigator.onLine === false) {
      showFailure();
      return;
    }
    markSigningOut();
    try {
      if (userId) await clearLocalDataOnSignOut({ userId, supabase: createClient(), engine }).catch(() => undefined);
      lock();
      await signOut();
      await lockAndWipe().catch(() => undefined);
    } catch (error) {
      if (isNavigationError(error)) {
        await lockAndWipe().catch(() => undefined);
        throw error;
      }
      markSigningOut(false);
      showFailure();
    }
  }, [engine, lock, lockAndWipe, userId]);
}
