"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Cloud, CloudAlert, CloudCheck, CloudOff, CloudUpload, RefreshCw, ShieldAlert, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useOnlineStatus } from "@/lib/pwa/use-online-status";
import { isSessionEndedCode } from "@/lib/sync/errors";
import type { SyncStatus as SyncStatusValue } from "@/lib/sync/types";
import { cn } from "@/lib/utils";
import { Count } from "@/components/common/count";

export type SyncIndicatorState = "synced" | "syncing" | "pending" | "offline" | "failed" | "session";

type SyncStatusProps = {
  status: SyncStatusValue;
  onRetry: () => unknown;
  onSessionEnded?: () => unknown;
  className?: string;
  review?: React.ReactNode;
  reviewCount?: number;
};

type Presentation = {
  icon: LucideIcon;
  label: string;
  tone: string;
};

const TICK_MS = 30_000;
const STALE_MS = 15 * 60_000;

export function syncIndicatorState(status: SyncStatusValue, online: boolean): SyncIndicatorState {
  if (!online || status.state === "offline") return "offline";
  if (status.state === "syncing") return "syncing";
  if (isSessionEndedCode(status.errorCode)) return "session";
  if (status.state === "error" || status.failed > 0) return "failed";
  if (status.pending > 0) return "pending";
  return "synced";
}

export function formatLastSync(lastSyncAt: string | undefined, now: number): string {
  if (!lastSyncAt) return "Not synced on this device yet";
  const at = Date.parse(lastSyncAt);
  if (Number.isNaN(at)) return "Not synced on this device yet";
  const minutes = Math.max(0, Math.round((now - at) / 60_000));
  if (minutes < 1) return "Last synced just now";
  if (minutes < 60) return `Last synced ${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Last synced ${hours}h ago`;
  const days = Math.round(hours / 24);
  return `Last synced ${days} ${days === 1 ? "day" : "days"} ago`;
}

function isStaleCopy(status: SyncStatusValue, now: number) {
  if (!status.offlineReady) return false;
  const at = Date.parse(status.lastSyncAt ?? "");
  return Number.isNaN(at) || now - at > STALE_MS;
}

function present(state: SyncIndicatorState, status: SyncStatusValue, stale: boolean): Presentation {
  switch (state) {
    case "offline":
      return {
        icon: CloudOff,
        label: status.pending > 0 ? `Offline · ${status.pending} pending` : "Offline",
        tone: "text-muted-foreground",
      };
    case "syncing":
      return { icon: RefreshCw, label: "Syncing", tone: "text-muted-foreground" };
    case "failed":
      return { icon: CloudAlert, label: "Sync failed", tone: "text-destructive" };
    case "session":
      return { icon: ShieldAlert, label: "Sign in again", tone: "text-destructive" };
    case "pending":
      return { icon: CloudUpload, label: `${status.pending} pending`, tone: "text-muted-foreground" };
    case "synced":
      return stale
        ? { icon: Cloud, label: "Saved", tone: "text-muted-foreground" }
        : { icon: CloudCheck, label: "Synced", tone: "text-muted-foreground" };
  }
}

function detail(state: SyncIndicatorState, status: SyncStatusValue, stale: boolean): string {
  switch (state) {
    case "offline":
      return status.pending > 0 ? "Changes are saved on this device and sync when you reconnect." : "You're offline.";
    case "syncing":
      return "Syncing your encrypted changes.";
    case "failed":
      return status.error ?? (status.failed > 0 ? `${status.failed} change${status.failed === 1 ? "" : "s"} couldn't sync.` : "Sync didn't finish.");
    case "session":
      return status.error ?? "Your session ended. Sign in again to keep syncing.";
    case "pending":
      return `${status.pending} change${status.pending === 1 ? "" : "s"} waiting to sync.`;
    case "synced":
      if (stale) return "Your changes are saved. Sync now to get changes from your other devices.";
      return status.offlineReady ? "Up to date and available offline." : "Up to date.";
  }
}

function actionHint(state: SyncIndicatorState): string {
  if (state === "offline") return "";
  if (state === "syncing") return "";
  if (state === "session") return "Select to sign in again.";
  return state === "failed" ? "Select to retry." : "Select to sync now.";
}

const DESKTOP_QUERY = "(min-width: 768px)";

function subscribeDesktop(onChange: () => void) {
  const list = window.matchMedia?.(DESKTOP_QUERY);
  list?.addEventListener("change", onChange);
  return () => list?.removeEventListener("change", onChange);
}

const isCompact = () => window.matchMedia?.(DESKTOP_QUERY).matches === false;

export function SyncStatus({ status, onRetry, onSessionEnded, className, review, reviewCount = 0 }: SyncStatusProps) {
  const online = useOnlineStatus();
  const compact = useSyncExternalStore(subscribeDesktop, isCompact, () => false);
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), TICK_MS);
    return () => window.clearInterval(id);
  }, []);

  const state = syncIndicatorState(status, online);
  const stale = isStaleCopy(status, now);
  const { icon: Icon, label, tone } = present(state, status, stale);
  const lastSync = formatLastSync(status.lastSyncAt, now);
  const description = detail(state, status, stale);
  const hint = actionHint(state);
  const busy = state === "syncing";
  const unavailable = state === "offline";
  const critical = state === "failed" || state === "session";

  const handleClick = () => {
    if (unavailable) {
      toast("You're offline", { description: "Changes sync automatically when you reconnect." });
      return;
    }
    if (busy) return;
    setNow(Date.now());
    if (state === "session" && onSessionEnded) {
      void onSessionEnded();
      return;
    }
    void onRetry();
  };

  const buttonClass = cn(
    "h-11 min-w-11 gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors duration-150 aria-disabled:cursor-default md:h-8 md:px-3",
    critical
      ? "border-destructive/25 bg-destructive/10 hover:bg-destructive/15"
      : "border-border bg-muted/60 hover:bg-muted hover:text-foreground",
    tone,
    className,
  );
  const content = (
    <>
      <Icon className={cn("size-4", busy && "motion-safe:animate-spin")} aria-hidden />
      <span className="hidden tabular-nums md:inline" aria-hidden>
        {label}
      </span>
    </>
  );
  const announcement = (
    <span className="sr-only" role="status" aria-live="polite">
      {critical || unavailable ? label : ""}
    </span>
  );

  if (compact || reviewCount > 0 || open) {
    return (
      <>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              aria-busy={busy || undefined}
              aria-label={`Sync status: ${label}. ${lastSync}.${reviewCount > 0 ? ` ${reviewCount} to review.` : ""}`}
              data-state-sync={state}
              className={buttonClass}
            >
              {content}
              {reviewCount > 0 && (
                <Count variant="badge" tone="warning" aria-hidden>
                  {reviewCount}
                </Count>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" sideOffset={8} aria-label="Sync status" className="gap-3 p-3">
            <PopoverHeader>
              <PopoverTitle>{label}</PopoverTitle>
              <PopoverDescription>{description}</PopoverDescription>
              <PopoverDescription className="text-xs">{lastSync}</PopoverDescription>
            </PopoverHeader>
            {reviewCount > 0 && review}
            <div className="flex flex-col gap-2">
              {!unavailable && (
                <Button className="h-11 md:h-9" onClick={handleClick} disabled={busy}>
                  {busy ? "Syncing…" : state === "session" && onSessionEnded ? "Sign in again" : "Sync now"}
                </Button>
              )}
              <Button asChild variant="outline" className="h-11 md:h-9">
                <Link href="/settings/data" onClick={() => setOpen(false)}>
                  Open Data & offline
                </Link>
              </Button>
            </div>
          </PopoverContent>
        </Popover>
        {announcement}
      </>
    );
  }

  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            onClick={handleClick}
            aria-disabled={unavailable || busy || undefined}
            aria-busy={busy || undefined}
            aria-label={[`Sync status: ${label}.`, lastSync + ".", hint].filter(Boolean).join(" ")}
            data-state-sync={state}
            className={buttonClass}
          >
            {content}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom" align="end" className="max-w-64">
          <div className="flex flex-col gap-0.5">
            <p className="font-medium">{description}</p>
            <p className="opacity-80">{lastSync}</p>
          </div>
        </TooltipContent>
      </Tooltip>
      {announcement}
    </TooltipProvider>
  );
}
