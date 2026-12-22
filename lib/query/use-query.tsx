"use client";

import { createContext, use, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createQueryCache, type QueryCache, type QuerySnapshot } from "@/lib/query/query-cache";

const QueryCacheContext = createContext<QueryCache | null>(null);

export function QueryCacheProvider({ cache, children }: { cache: QueryCache | null; children: React.ReactNode }) {
  return <QueryCacheContext value={cache}>{children}</QueryCacheContext>;
}

export function useQueryCache(): QueryCache {
  const shared = use(QueryCacheContext);
  const [local, setLocal] = useState<QueryCache | null>(null);
  const disposal = useRef<ReturnType<typeof setTimeout>>(undefined);
  let cache = shared ?? local;
  if (!cache) {
    cache = createQueryCache();
    setLocal(cache);
  }

  useEffect(() => {
    if (!local) return;
    clearTimeout(disposal.current);
    return () => {
      disposal.current = setTimeout(() => local.dispose());
    };
  }, [local]);

  return cache;
}

type UseQueryOptions<T> = {
  key: string;
  load: () => Promise<T>;
  staleMs: number;
  pollMs?: number;
};

export function useQuery<T>({ key, load, staleMs, pollMs }: UseQueryOptions<T>): QuerySnapshot<T> & { refresh: () => Promise<void> } {
  const cache = useQueryCache();
  const subscribe = useCallback((listener: () => void) => cache.subscribe(key, listener), [cache, key]);
  const getSnapshot = useCallback(() => cache.getSnapshot<T>(key), [cache, key]);
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const latest = useRef(load);

  useEffect(() => {
    latest.current = load;
  });

  const { epoch } = snapshot;
  useEffect(() => {
    void cache.fetch(key, () => latest.current(), { staleMs }).catch(() => undefined);
  }, [cache, key, staleMs, epoch]);

  useEffect(() => {
    const revalidate = () => {
      if (document.visibilityState === "visible") void cache.fetch(key, () => latest.current(), { staleMs }).catch(() => undefined);
    };
    const timer = pollMs ? setInterval(revalidate, pollMs) : undefined;
    window.addEventListener("online", revalidate);
    document.addEventListener("visibilitychange", revalidate);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", revalidate);
      document.removeEventListener("visibilitychange", revalidate);
    };
  }, [cache, key, staleMs, pollMs]);

  const refresh = useCallback(async () => {
    await cache.fetch(key, () => latest.current(), { staleMs, force: true }).catch(() => undefined);
  }, [cache, key, staleMs]);

  return { ...snapshot, refresh };
}
