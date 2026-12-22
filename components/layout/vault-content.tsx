"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { CloudOff, Loader2, RotateCw } from "lucide-react";
import { isSessionEndedCode } from "@/lib/sync/errors";
import { useVaultSync } from "@/lib/vault-store";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/common/empty-state";
import { SettingsSkeleton } from "@/components/layout/settings-skeleton";
import { SessionEndedState } from "@/components/offline/session-ended";
import DashboardLoading from "@/app/(app)/(dashboard)/loading";
import BankAccountsLoading from "@/app/(app)/bank-accounts/loading";
import CreditCardsLoading from "@/app/(app)/credit-cards/loading";
import DebitCardsLoading from "@/app/(app)/debit-cards/loading";
import DocumentsLoading from "@/app/(app)/documents/loading";
import EmailsMobileLoading from "@/app/(app)/emails-mobile/loading";
import MoneyLoading from "@/app/(app)/money/loading";
import QuickUpdateLoading from "@/app/(app)/money/update/loading";
import ImportantDatesLoading from "@/app/(app)/notes/dates/loading";
import NotesLoading from "@/app/(app)/notes/loading";
import PasswordsLoading from "@/app/(app)/passwords/loading";
import SharedLoading from "@/app/(app)/shared/loading";
import VehicleLoading from "@/app/(app)/vehicle/loading";

const ROUTE_SKELETONS: [string, React.ComponentType][] = [
  ["/bank-accounts", BankAccountsLoading],
  ["/credit-cards", CreditCardsLoading],
  ["/debit-cards", DebitCardsLoading],
  ["/documents", DocumentsLoading],
  ["/emails-mobile", EmailsMobileLoading],
  ["/money/update", QuickUpdateLoading],
  ["/money", MoneyLoading],
  ["/notes/dates", ImportantDatesLoading],
  ["/notes", NotesLoading],
  ["/passwords", PasswordsLoading],
  ["/shared", SharedLoading],
  ["/vehicle", VehicleLoading],
  ["/settings", SettingsSkeleton],
];

function skeletonFor(pathname: string) {
  const match = ROUTE_SKELETONS.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  const RouteSkeleton = match ? match[1] : DashboardLoading;
  return <RouteSkeleton />;
}

function VaultLoadFailed() {
  const { retry, status } = useVaultSync();
  const [retrying, setRetrying] = useState(false);
  const offline = status.errorCode === "network" || status.state === "offline";

  async function onRetry() {
    setRetrying(true);
    try {
      await retry();
    } finally {
      setRetrying(false);
    }
  }

  return (
    <EmptyState
      icon={CloudOff}
      title={offline ? "You're offline" : "Couldn't load your vault"}
      description={
        offline
          ? "This device has no offline copy of your vault. Connect to the internet to load it, then turn on offline access in Settings > Data & offline for next time."
          : (status.error ?? "Vault couldn't reach the server. Your data is safe — try again in a moment.")
      }
    >
      <Button className="h-11 gap-1.5 px-4 md:h-9" onClick={onRetry} disabled={retrying}>
        {retrying ? <Loader2 className="motion-safe:animate-spin" aria-hidden /> : <RotateCw aria-hidden />}
        {retrying ? "Retrying…" : "Try again"}
      </Button>
    </EmptyState>
  );
}

export function VaultContent({ children }: { children: React.ReactNode }) {
  const { phase, sessionEnded, status } = useVaultSync();
  const pathname = usePathname();

  if (sessionEnded || (phase === "error" && isSessionEndedCode(status.errorCode))) return <SessionEndedState />;
  if (phase === "ready") return children;
  if (phase === "error") return <VaultLoadFailed />;
  return skeletonFor(pathname);
}
