import type { MySession, SecurityEventKind, Tables } from "@/lib/supabase/database.types";
import { coarseDevice, deviceKind, type DeviceKind } from "@/lib/sharing/device";

export type SecurityEventRow = Pick<Tables<"security_events">, "id" | "kind" | "at" | "device" | "approx_location" | "session_id">;

export type SessionView = {
  id: string;
  current: boolean;
  device: string;
  kind: DeviceKind;
  ip: string | null;
  location: string | null;
  signedInAt: string | null;
  lastActiveAt: string | null;
  expiresAt: string | null;
};

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3}|x)$/;
const IPV6_MASKED = /^[0-9a-f:]+\/(?:48|\d{1,2})$/i;
const IPV6 = /^[0-9a-f:]+$/i;

export function maskIp(ip: string | null | undefined): string | null {
  const value = ip?.trim();
  if (!value) return null;
  const v4 = IPV4.exec(value.replace(/^::ffff:/i, ""));
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.x`;
  if (IPV6_MASKED.test(value)) {
    const [address] = value.split("/");
    return `${expandPrefix(address)}::/48`;
  }
  if (IPV6.test(value) && value.includes(":")) return `${expandPrefix(value)}::/48`;
  return null;
}

function expandPrefix(address: string): string {
  const [head, tail = ""] = address.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = address.includes("::") ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right] : left;
  return groups
    .slice(0, 3)
    .map((group) => (group || "0").toLowerCase().replace(/^0+(?=.)/, ""))
    .join(":");
}

function signInLocations(events: SecurityEventRow[]): Map<string, string> {
  const locations = new Map<string, string>();
  const sorted = [...events].sort((a, b) => b.at.localeCompare(a.at));
  for (const event of sorted) {
    if (event.kind !== "signed_in" || !event.session_id || !event.approx_location) continue;
    if (!locations.has(event.session_id)) locations.set(event.session_id, event.approx_location);
  }
  return locations;
}

function time(value: string | null): number {
  const parsed = value ? Date.parse(value) : NaN;
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function toSessionViews(rows: MySession[], events: SecurityEventRow[] = []): SessionView[] {
  const locations = signInLocations(events);
  const seen = new Set<string>();
  const views: SessionView[] = [];
  for (const row of rows) {
    if (!row?.id || seen.has(row.id)) continue;
    seen.add(row.id);
    const device = coarseDevice(row.user_agent);
    views.push({
      id: row.id,
      current: row.is_current === true,
      device,
      kind: deviceKind(device),
      ip: maskIp(row.ip),
      location: locations.get(row.id) ?? null,
      signedInAt: row.created_at,
      lastActiveAt: row.last_active_at ?? row.created_at,
      expiresAt: row.not_after,
    });
  }
  return views.sort((a, b) => Number(b.current) - Number(a.current) || time(b.lastActiveAt) - time(a.lastActiveAt));
}

export type SecurityEventTone = "default" | "success" | "warning";

const EVENT_LABELS: Record<SecurityEventKind, { label: string; tone: SecurityEventTone }> = {
  signed_in: { label: "Signed in", tone: "default" },
  signed_out: { label: "Signed out", tone: "default" },
  account_password_changed: { label: "Sign-in with master password updated", tone: "default" },
  password_reset: { label: "Master password reset for sign-in", tone: "warning" },
  session_revoked: { label: "A session was signed out", tone: "warning" },
  other_sessions_revoked: { label: "Other sessions signed out", tone: "warning" },
  all_sessions_revoked: { label: "Signed out everywhere", tone: "warning" },
  master_password_changed: { label: "Master password changed", tone: "default" },
  recovery_used: { label: "Recovery key used", tone: "warning" },
  recovery_key_regenerated: { label: "New recovery key created", tone: "warning" },
  offline_enabled: { label: "Offline mode turned on", tone: "default" },
  offline_disabled: { label: "Offline mode turned off", tone: "default" },
  backup_exported: { label: "Backup exported", tone: "default" },
  backup_restored: { label: "Backup restored", tone: "warning" },
  device_removed: { label: "Device removed", tone: "default" },
  remote_recovery_set: { label: "Remote recovery set up", tone: "warning" },
  remote_recovery_removed: { label: "Remote recovery turned off", tone: "warning" },
  remote_recovery_opened: { label: "Remote recovery opened", tone: "warning" },
  remote_recovery_used: { label: "Master password reset with remote recovery", tone: "warning" },
  remote_recovery_locked: { label: "Remote recovery locked after wrong answers", tone: "warning" },
  sign_in_failed: { label: "Wrong password at sign-in", tone: "warning" },
  sign_in_locked: { label: "Sign-in paused after too many attempts", tone: "warning" },
};

export function describeSecurityEvent(kind: string): { label: string; tone: SecurityEventTone } {
  return EVENT_LABELS[kind as SecurityEventKind] ?? { label: "Security activity", tone: "default" };
}

export function eventMeta(event: Pick<SecurityEventRow, "device" | "approx_location">): string {
  return [event.device, event.approx_location].filter((part): part is string => Boolean(part?.trim())).join(" · ");
}
