import { useSyncExternalStore } from "react";

type Connection = EventTarget & { saveData?: boolean; type?: string };

function connection(): Connection | undefined {
  return typeof navigator === "undefined" ? undefined : (navigator as Navigator & { connection?: Connection }).connection;
}

export function isMeteredConnection(): boolean {
  const current = connection();
  return current?.saveData === true || current?.type === "cellular";
}

function subscribe(onChange: () => void) {
  const current = connection();
  current?.addEventListener?.("change", onChange);
  return () => current?.removeEventListener?.("change", onChange);
}

export function useMeteredConnection(): boolean {
  return useSyncExternalStore(subscribe, isMeteredConnection, () => false);
}
