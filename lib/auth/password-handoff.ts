export type PasswordHandoff = { password: string; secret: string; derived: boolean };

const EXPIRY_MS = 10 * 60_000;

let held: PasswordHandoff | null = null;
let attempted = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of [...listeners]) listener();
}

export function holdPasswordHandoff(handoff: PasswordHandoff) {
  clearTimeout(timer);
  held = handoff;
  attempted = false;
  timer = setTimeout(clearPasswordHandoff, EXPIRY_MS);
  emit();
}

export function clearPasswordHandoff() {
  clearTimeout(timer);
  held = null;
  attempted = false;
  emit();
}

export function subscribePasswordHandoff(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isPasswordHandoffReady() {
  return held !== null && !attempted;
}

export function takeHandoffPassword(): string | null {
  if (!held || attempted) return null;
  attempted = true;
  emit();
  return held.password;
}

export function heldLoginState(password: string): "current" | "outdated" | "unknown" {
  if (!held) return "unknown";
  return held.derived && held.password === password ? "current" : "outdated";
}

export function takeOutdatedLoginSecret(password: string): string | null {
  const current = held;
  clearPasswordHandoff();
  if (!current || (current.derived && current.password === password)) return null;
  return current.secret;
}
