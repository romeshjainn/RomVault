import { checkForUpdate, getUpdateSnapshot, subscribeUpdates } from "@/lib/ota/updater";

export function watchWebUpdates(onAvailable: () => void): () => void {
  let shown: string | null = null;
  const notify = () => {
    const { isNative, status, latest } = getUpdateSnapshot();
    if (isNative || status !== "available" || !latest || latest.id === shown) return;
    shown = latest.id;
    onAvailable();
  };
  const check = () => {
    if (document.visibilityState === "visible" && !getUpdateSnapshot().isNative) void checkForUpdate([]);
  };
  const unsubscribe = subscribeUpdates(notify);
  document.addEventListener("visibilitychange", check);
  window.addEventListener("online", check);
  notify();
  check();
  return () => {
    unsubscribe();
    document.removeEventListener("visibilitychange", check);
    window.removeEventListener("online", check);
  };
}
