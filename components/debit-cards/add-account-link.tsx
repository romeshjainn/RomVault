"use client";

import Link from "next/link";
import { useVaultSession } from "@/lib/vault/session-provider";
import { stashCardDraft } from "@/components/debit-cards/card-draft-stash";

export function AddAccountLink({ draft }: { draft: unknown }) {
  const { onLock } = useVaultSession();
  return (
    <Link href="/bank-accounts?new=1" onClick={() => stashCardDraft(draft, onLock)} className="font-medium text-foreground underline underline-offset-4">
      Add a bank account
    </Link>
  );
}
