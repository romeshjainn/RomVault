"use client";

import { useEffect, useState } from "react";
import { BACKOFF_MAX_MS } from "@/lib/vault/backoff";

export function useRetryCountdown(retryAt: number | null): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (retryAt === null) return;
    let timer = window.setTimeout(tick, 0);
    function tick() {
      const current = Date.now();
      setNow(current);
      const left = (retryAt as number) - current;
      if (left > 0) timer = window.setTimeout(tick, left % 1_000 || 1_000);
    }
    return () => window.clearTimeout(timer);
  }, [retryAt]);

  if (retryAt === null) return 0;
  return Math.min(Math.max(0, Math.ceil((retryAt - now) / 1000)), BACKOFF_MAX_MS / 1000);
}
