"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import type { SyncEngine } from "@/lib/sync/engine";
import { useVaultSession } from "@/lib/vault/session-provider";
import { forgetDevice } from "@/components/auth/forget-device";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

type ForgetDeviceDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  engine: Pick<SyncEngine, "stop"> | null;
};

export function ForgetDeviceDialog({ open, onOpenChange, engine }: ForgetDeviceDialogProps) {
  const { userId, lockAndWipe } = useVaultSession();
  const [pending, setPending] = useState(false);

  async function handleForget() {
    if (!userId) return;
    setPending(true);
    try {
      await forgetDevice({ userId, engine, lockAndWipe });
      onOpenChange(false);
    } finally {
      setPending(false);
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Lock and forget this device?</AlertDialogTitle>
          <AlertDialogDescription>
            You&apos;re offline, so Vault can&apos;t sign out normally. This removes your vault from this device now. Changes and files that
            haven&apos;t synced yet are lost for good. You need a connection to sign in again. This session stays listed until you sign it out from another device in Settings.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending} className="h-11 md:h-9">
            Cancel
          </AlertDialogCancel>
          <Button type="button" variant="destructive" className="h-11 md:h-9" disabled={pending || !userId} onClick={() => void handleForget()}>
            {pending && <Loader2 className="motion-safe:animate-spin" aria-hidden />}
            {pending ? "Removing…" : "Remove from this device"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
