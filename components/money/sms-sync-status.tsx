"use client";

import { MessageSquareText, RefreshCw } from "lucide-react";
import { formatDateTime, plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useSmsSync } from "@/components/money/sms-sync-provider";

export function SmsSyncStatus() {
  const sms = useSmsSync();
  if (!sms?.permission) return null;
  const { permission, running, error, last, questions = 0 } = sms;

  const detail =
    permission === "denied"
      ? "SMS access is off. Turn it on in Android settings."
      : permission === "prompt"
        ? "Update balances automatically. Messages stay on this phone and OTPs are skipped."
        : running
          ? "Checking new messages…"
          : last?.lastSyncAt
            ? `${formatDateTime(new Date(last.lastSyncAt).toISOString())} · ${plural(last.processed, "message")}, ${plural(last.updates, "balance update")}`
            : "Not synced yet";

  return (
    <section id="bank-sms" aria-label="Bank SMS sync" className="flex scroll-mt-20 min-h-14 items-center gap-3 rounded-xl border bg-card px-4 py-2 shadow-card md:px-5">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-current/10 text-cat-bank">
        <MessageSquareText className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1" role="status">
        <p className="text-sm font-medium">Bank SMS</p>
        <p className="text-xs text-muted-foreground">{detail}</p>
        {error && !running && <p className="text-xs text-destructive">{error}</p>}
      </div>
      {permission === "granted" && questions > 0 && (
        <Button variant="outline" className="h-11 shrink-0 px-3 md:h-9" disabled={running} onClick={sms.review}>
          Review {questions}
          <span className="sr-only"> possible duplicate {questions === 1 ? "payment" : "payments"}</span>
        </Button>
      )}
      {permission === "granted" ? (
        <Button
          variant="ghost"
          size="icon"
          className="-mr-2 size-11 shrink-0 text-muted-foreground md:size-9"
          aria-label="Sync bank SMS now"
          disabled={running}
          onClick={sms.syncNow}
        >
          <RefreshCw className={cn(running && "motion-safe:animate-spin")} aria-hidden />
        </Button>
      ) : (
        <Button variant="outline" className="h-11 shrink-0 px-3 md:h-9" onClick={permission === "denied" ? sms.openSettings : sms.enable}>
          {permission === "denied" ? "Settings" : "Turn on"}
        </Button>
      )}
    </section>
  );
}
