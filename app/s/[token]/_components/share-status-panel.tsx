import { Ban, Clock3, Eye, KeyRound, Link2Off, RefreshCw, ShieldAlert, Timer, WifiOff } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export type ShareProblem =
  | "missing_key"
  | "not_found"
  | "expired"
  | "revoked"
  | "exhausted"
  | "rate_limited"
  | "decrypt_failed"
  | "unavailable"
  | "network_error";

const PROBLEMS: Record<ShareProblem, { icon: LucideIcon; title: string; description: string; retry?: boolean }> = {
  missing_key: {
    icon: KeyRound,
    title: "This link is incomplete",
    description: "The part of the link that unlocks these documents is missing. Ask the sender to copy the full link again.",
  },
  not_found: {
    icon: Link2Off,
    title: "Link not found",
    description: "This link doesn't exist or has been removed. Check that you copied the whole link.",
  },
  expired: {
    icon: Clock3,
    title: "This link has expired",
    description: "Shared links only work for a limited time. Ask the sender for a new link.",
  },
  revoked: {
    icon: Ban,
    title: "Access was turned off",
    description: "The sender revoked this link, so its documents are no longer available. Ask the sender if you still need it.",
  },
  exhausted: {
    icon: Eye,
    title: "View limit reached",
    description: "This link could only be opened a set number of times. Ask the sender for a new link.",
  },
  rate_limited: {
    icon: Timer,
    title: "Too many attempts",
    description: "This link has been opened too often in a short time. Wait a few minutes, then try again.",
    retry: true,
  },
  decrypt_failed: {
    icon: ShieldAlert,
    title: "These documents can't be unlocked",
    description: "The link's key doesn't match its contents. It may have been changed or copied incorrectly.",
  },
  unavailable: {
    icon: RefreshCw,
    title: "Something went wrong",
    description: "The shared documents couldn't be loaded right now. Try again in a moment.",
    retry: true,
  },
  network_error: {
    icon: WifiOff,
    title: "Couldn't connect",
    description: "Check your internet connection, then try opening the link again.",
    retry: true,
  },
};

type ShareStatusPanelProps = {
  problem: ShareProblem;
  onRetry?: () => void;
};

export function ShareStatusPanel({ problem, onRetry }: ShareStatusPanelProps) {
  const { icon: Icon, title, description, retry } = PROBLEMS[problem];

  return (
    <section
      aria-labelledby="share-status-title"
      className="flex flex-col items-center rounded-xl border border-dashed bg-subtle px-6 py-12 text-center md:py-16"
    >
      <span className="flex size-12 items-center justify-center rounded-xl border bg-card text-muted-foreground shadow-card">
        <Icon className="size-5" aria-hidden />
      </span>
      <h1 id="share-status-title" className="mt-4 text-xl font-semibold tracking-tight">
        {title}
      </h1>
      <p className="mt-1 max-w-sm text-sm text-pretty text-muted-foreground">{description}</p>
      {retry && onRetry && (
        <Button variant="outline" className="mt-6 h-11 bg-card px-4 md:h-9" onClick={onRetry}>
          <RefreshCw aria-hidden />
          Try again
        </Button>
      )}
    </section>
  );
}
