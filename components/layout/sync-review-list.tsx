"use client";

import Link from "next/link";
import { plural } from "@/lib/format";
import { useVault, type ConflictNotice } from "@/lib/vault-store";
import { balanceMayBeReplaced, describeConflict } from "@/components/layout/sync-review";
import { Button } from "@/components/ui/button";
import { PopoverClose } from "@/components/ui/popover";

type SyncReviewListProps = {
  conflicts: readonly ConflictNotice[];
  unreadable: number;
  onDismissConflict: (notice: ConflictNotice) => void;
  onDismissUnreadable: () => void;
};

export function SyncReviewList({ conflicts, unreadable, onDismissConflict, onDismissUnreadable }: SyncReviewListProps) {
  const state = useVault();

  return (
    <section aria-label="Needs review" className="space-y-1.5">
      <h3 className="text-xs font-medium text-muted-foreground">Needs review</h3>
      <ul className="max-h-64 divide-y overflow-y-auto rounded-lg border">
        {unreadable > 0 && (
          <li className="space-y-1 p-3">
            <p className="font-medium">{plural(unreadable, "item")} couldn&apos;t be opened</p>
            <p className="text-xs text-muted-foreground">They may have been saved with a different key. They stay hidden and untouched.</p>
            <Button variant="ghost" className="-ml-2 h-11 px-2 md:h-8" onClick={onDismissUnreadable}>
              Dismiss
            </Button>
          </li>
        )}
        {conflicts.map((notice, index) => {
          const { title, href } = describeConflict(state, notice);
          return (
            <li key={`${conflicts.length - index}:${notice.id}`} className="space-y-1 p-3">
              <p className="font-medium wrap-anywhere">{title}</p>
              <p className="text-xs text-muted-foreground">
                Edited on two devices. The newer edit, made on {notice.winner === "local" ? "this" : "another"} device, was kept.
                {balanceMayBeReplaced(notice) && " Check that the balance includes your recent entries."}
              </p>
              <div className="-ml-2 flex gap-1">
                {href && (
                  <PopoverClose asChild>
                    <Button asChild variant="ghost" className="h-11 px-2 md:h-8">
                      <Link href={href} aria-label={`Open ${title}`}>
                        Open item
                      </Link>
                    </Button>
                  </PopoverClose>
                )}
                <Button variant="ghost" className="h-11 px-2 md:h-8" aria-label={`Dismiss ${title}`} onClick={() => onDismissConflict(notice)}>
                  Dismiss
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
