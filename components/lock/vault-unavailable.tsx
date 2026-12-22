"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CloudOff, Loader2, LogIn, RotateCw, ShieldAlert, WifiOff } from "lucide-react";
import type { VaultLoadError } from "@/lib/vault/session-core";
import { Button } from "@/components/ui/button";
import { SignOutButton } from "@/components/auth/sign-out-button";

const CONTENT: Record<VaultLoadError, { icon: typeof WifiOff; title: string; description: string }> = {
  offline: {
    icon: WifiOff,
    title: "You're offline",
    description:
      "Connect to the internet to unlock Vault. To unlock without a connection later, turn on offline mode in Settings.",
  },
  network: {
    icon: CloudOff,
    title: "Can't reach Vault",
    description: "Your vault didn't load. Check your connection and try again.",
  },
  corrupt: {
    icon: ShieldAlert,
    title: "Your vault couldn't be opened",
    description: "Nothing was changed. Try again in a moment.",
  },
  signed_out: {
    icon: LogIn,
    title: "You're signed out",
    description: "Sign in again to open your vault.",
  },
};

async function outageDescription(): Promise<string | null> {
  try {
    const response = await fetch("/api/health?deep=1", { cache: "no-store", signal: AbortSignal.timeout(5_000) });
    if (!response.ok) return null;
    const body = (await response.json()) as { supabase?: unknown };
    return body.supabase === "down"
      ? "Your connection works, but the service that stores your vault isn't answering. Nothing was changed. Try again in a few minutes."
      : null;
  } catch {
    return null;
  }
}

type VaultUnavailableProps = {
  error: VaultLoadError;
  onRetry: () => Promise<void>;
};

export function VaultUnavailable({ error, onRetry }: VaultUnavailableProps) {
  const [pending, setPending] = useState(false);
  const [outage, setOutage] = useState<string | null>(null);
  const { icon: Icon, title, description } = CONTENT[error];

  useEffect(() => {
    if (error !== "network") return;
    let live = true;
    void outageDescription().then((next) => live && setOutage(next));
    return () => {
      live = false;
    };
  }, [error]);

  async function retry() {
    setPending(true);
    try {
      await onRetry();
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <section
        role="alert"
        aria-labelledby="vault-unavailable-title"
        className="flex flex-col items-center rounded-xl border bg-card p-5 text-center shadow-card md:p-6"
      >
        <span className="flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
          <Icon className="size-5" aria-hidden />
        </span>
        <h1 id="vault-unavailable-title" className="mt-4 text-xl font-semibold tracking-tight">
          {title}
        </h1>
        <p className="mt-1 text-sm text-pretty text-muted-foreground">{(error === "network" && outage) || description}</p>
        {error === "signed_out" ? (
          <Button asChild className="mt-6 h-11 w-full md:h-9">
            <Link href="/login">Sign in</Link>
          </Button>
        ) : (
          <Button type="button" onClick={retry} disabled={pending} className="mt-6 h-11 w-full md:h-9">
            {pending ? <Loader2 className="motion-safe:animate-spin" aria-hidden /> : <RotateCw aria-hidden />}
            {pending ? "Trying again…" : "Try again"}
          </Button>
        )}
      </section>
      {error !== "signed_out" && (
        <div className="mt-5 flex justify-center">
          <SignOutButton />
        </div>
      )}
    </div>
  );
}
