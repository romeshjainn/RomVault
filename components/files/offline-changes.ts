const listeners = new Set<() => void>();
let revision = 0;

export function subscribeOffline(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function offlineRevision() {
  return revision;
}

export function notifyOfflineChanged() {
  revision += 1;
  listeners.forEach((listener) => listener());
}
