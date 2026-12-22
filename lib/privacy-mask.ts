type Override = { base: boolean; masked: boolean } | null;

let override: Override = null;
const listeners = new Set<() => void>();

function set(next: Override) {
  override = next;
  for (const listener of listeners) listener();
}

export function subscribePrivacyMask(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const getPrivacyMaskOverride = () => override;

export function setPrivacyMask(base: boolean, masked: boolean) {
  set(masked === base ? null : { base, masked });
}

export function resetPrivacyMask() {
  if (override !== null) set(null);
}

export function isPrivacyMasked(base: boolean, current: Override) {
  return current && current.base === base ? current.masked : base;
}
