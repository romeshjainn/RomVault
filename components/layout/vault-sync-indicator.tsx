"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { plural } from "@/lib/format";
import { useVaultSync, type ConflictNotice } from "@/lib/vault-store";
import { balanceMayBeReplaced } from "@/components/layout/sync-review";
import { SyncReviewList } from "@/components/layout/sync-review-list";
import { SyncStatus } from "@/components/layout/sync-status";
import { useSignInAgain } from "@/components/offline/session-ended";

export function conflictNoticeText(notices: readonly ConflictNotice[]): { title: string; description: string } {
  const count = notices.length;
  const localWins = notices.filter((notice) => notice.winner === "local").length;
  const title = count === 1 ? "An item was edited on two devices" : `${count} items were edited on two devices`;
  const description =
    localWins === count
      ? count === 1
        ? "The newer edit, made on this device, was kept."
        : "The newer edits, made on this device, were kept."
      : localWins === 0
        ? count === 1
          ? "The newer edit, made on another device, was kept and replaced the change made here."
          : "The newer edits, made on another device, were kept and replaced the changes made here."
        : "Vault kept the most recent edit of each item.";
  const balances = notices.filter(balanceMayBeReplaced).length;
  if (balances === 0) return { title, description };
  return { title, description: `${description} Check that the ${balances === 1 ? "balance includes" : "balances include"} your recent entries.` };
}

export function VaultSyncIndicator() {
  const { phase, status, undecryptable, conflicts, recentConflicts, syncNow } = useVaultSync();
  const { signInAgain } = useSignInAgain();
  const [dismissedConflicts, setDismissedConflicts] = useState<readonly ConflictNotice[]>([]);
  const [dismissedUnreadable, setDismissedUnreadable] = useState(0);
  const reported = useRef(0);
  const reportedConflicts = useRef(conflicts ?? 0);

  useEffect(() => {
    const previous = reported.current;
    reported.current = undecryptable;
    if (undecryptable <= previous) return;
    toast.error(`${plural(undecryptable, "item")} couldn't be decrypted`, {
      description: "They may have been saved with a different key. They stay hidden and untouched.",
    });
  }, [undecryptable]);

  useEffect(() => {
    const total = conflicts ?? 0;
    const added = total - reportedConflicts.current;
    reportedConflicts.current = total;
    if (added <= 0) return;
    const latest = (recentConflicts ?? []).slice(0, added);
    if (!latest.length) return;
    const { title, description } = conflictNoticeText(latest);
    toast(title, { id: "vault-sync-conflict", description });
  }, [conflicts, recentConflicts]);

  if (phase !== "ready") return null;

  const openConflicts = (recentConflicts ?? []).filter((notice) => !dismissedConflicts.includes(notice));
  const unreadable = undecryptable > dismissedUnreadable ? undecryptable : 0;

  return (
    <SyncStatus
      status={status}
      reviewCount={openConflicts.length + (unreadable > 0 ? 1 : 0)}
      review={
        <SyncReviewList
          conflicts={openConflicts}
          unreadable={unreadable}
          onDismissConflict={(notice) => setDismissedConflicts((current) => [...current, notice])}
          onDismissUnreadable={() => setDismissedUnreadable(undecryptable)}
        />
      }
      onSessionEnded={signInAgain}
      onRetry={() =>
        syncNow().catch(() => toast.error("Sync didn't finish", { description: "Check your connection and try again." }))
      }
    />
  );
}
