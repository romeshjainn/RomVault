import { describe, expect, it } from "vitest";
import type { User } from "@supabase/supabase-js";
import { DEVICE_ID_KEY_PREFIX, deviceIdFor, deviceLabel, registerDevice, type DevicesClient } from "@/components/account/device-registry";
import { accountReference, toAccountInfo } from "@/components/account/use-account";
import { summarizeFailures } from "@/components/settings/backup-failures";
import { overallPercent } from "@/components/settings/backup-progress";
import { offlineReadiness, syncSummary } from "@/components/settings/offline-status";
import { formatBytes, graceLabel, minutesLabel, percent, usageSegments } from "@/components/settings/settings-format";
import { findSettingsSection, settingsGroups, settingsSections } from "@/components/settings/settings-sections";
import type { SyncStatus } from "@/lib/sync/types";

const USER = "7f0c1f7e-5d7a-4f43-9d6b-0b1a2c3d4e5f";

function memoryStorage() {
  const map = new Map<string, string>();
  return { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => void map.set(key, value), map };
}

const idle: SyncStatus = { state: "idle", pending: 0, failed: 0, offlineReady: false };

describe("settings sections", () => {
  it("has the six sections with unique ids and valid groups", () => {
    expect(new Set(settingsSections.map((section) => section.id)).size).toBe(settingsSections.length);
    expect(settingsSections.every((section) => settingsGroups.includes(section.group))).toBe(true);
    expect(settingsSections.map((section) => section.label)).toEqual(["Profile", "Security", "Card bill reminders", "Appearance", "Data & offline", "About"]);
    expect(findSettingsSection("nope")).toBeUndefined();
  });
});

describe("formatting", () => {
  it("formats bytes", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(1024 ** 3)).toBe("1 GB");
    expect(formatBytes(248 * 1024 ** 2)).toBe("248 MB");
  });

  it("computes usage segments and percentages", () => {
    expect(usageSegments(0, 100, 24)).toBe(0);
    expect(usageSegments(1, 1_000_000, 24)).toBe(1);
    expect(usageSegments(200, 100, 24)).toBe(24);
    expect(percent(1, 3)).toBe(33);
    expect(percent(5, 0)).toBe(0);
  });

  it("labels lock options", () => {
    expect(minutesLabel(1)).toBe("1 minute");
    expect(minutesLabel(15)).toBe("15 minutes");
    expect(minutesLabel(60)).toBe("1 hour");
    expect(graceLabel(0)).toBe("Immediately");
    expect(graceLabel(30)).toBe("After 30 seconds");
    expect(graceLabel(300)).toBe("After 5 minutes");
  });
});

describe("backup progress", () => {
  it("maps phases onto a monotonic overall percentage", () => {
    const steps = [
      overallPercent({ phase: "verifying", done: 0, total: 1 }),
      overallPercent({ phase: "items", done: 5, total: 10 }),
      overallPercent({ phase: "attachments", done: 0, total: 0 }),
      overallPercent({ phase: "finalizing", done: 0, total: 1 }),
      overallPercent({ phase: "done", done: 1, total: 1 }),
    ];
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(steps.at(-1)).toBe(100);
  });

  it("summarises failures by kind and reason without ids", () => {
    const lines = summarizeFailures([
      { kind: "item", id: "secret-id-1", reason: "decrypt_failed" },
      { kind: "item", id: "secret-id-2", reason: "decrypt_failed" },
      { kind: "attachment", id: "f", reason: "quota_exceeded" },
    ]);
    expect(lines).toEqual(["2 items couldn't be decrypted", "1 file couldn't be saved because storage is full"]);
    expect(lines.join(" ")).not.toContain("secret-id");
  });
});

describe("offline status", () => {
  it("reports readiness", () => {
    const saved = { appSaved: true, filesSaved: true, filesFailed: false };
    expect(offlineReadiness(false, null, true, saved).label).toBe("Off");
    expect(offlineReadiness(true, { ...idle, offlineReady: true }, false, saved).label).toBe("Ready");
    expect(offlineReadiness(true, idle, false, saved).tone).toBe("error");
    expect(offlineReadiness(true, idle, true, saved).label).toBe("Preparing");
    expect(offlineReadiness(true, { ...idle, state: "error" }, true, saved).label).toBe("Not ready");
    const ready = { ...idle, offlineReady: true };
    expect(offlineReadiness(true, ready, true, { ...saved, appSaved: false }).label).toBe("Preparing");
    expect(offlineReadiness(true, ready, false, { ...saved, appSaved: false }).label).toBe("Not ready");
    expect(offlineReadiness(true, ready, true, { ...saved, filesSaved: false }).label).toBe("Preparing");
    expect(offlineReadiness(true, ready, true, { ...saved, filesSaved: false, filesFailed: true }).label).toBe("Files missing");
  });

  it("summarises sync state", () => {
    expect(syncSummary(null, true)).toMatch(/unlocked/);
    expect(syncSummary(idle, false)).toMatch(/Offline/);
    expect(syncSummary({ ...idle, state: "syncing" }, true)).toBe("Syncing…");
    expect(syncSummary(idle, true)).toBe("Not synced yet");
    expect(syncSummary({ ...idle, lastSyncAt: new Date().toISOString() }, true)).toMatch(/^Last synced/);
    expect(syncSummary({ ...idle, state: "error", error: "raw server text" }, true)).not.toContain("raw server text");
  });
});

describe("device registry", () => {
  it("creates one stable id per user and replaces tampered values", () => {
    const storage = memoryStorage();
    const first = deviceIdFor(USER, storage);
    expect(deviceIdFor(USER, storage)).toBe(first);
    expect(deviceIdFor("other-user", storage)).not.toBe(first);
    storage.setItem(`${DEVICE_ID_KEY_PREFIX}${USER}`, "not-a-uuid");
    expect(deviceIdFor(USER, storage)).not.toBe("not-a-uuid");
  });

  it("labels devices coarsely", () => {
    expect(deviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36")).toBe("Chrome on Windows");
    expect(deviceLabel(undefined)).toBe("Unknown device");
  });

  it("upserts only non-sensitive device fields", async () => {
    let payload: unknown;
    let options: unknown;
    const client = {
      from: () => ({
        upsert: async (value: unknown, opts: unknown) => {
          payload = value;
          options = opts;
          return { error: null };
        },
      }),
    } as unknown as DevicesClient;
    await registerDevice(client, { id: "d", userId: USER, label: "Chrome on Windows", offlineEnabled: true, now: new Date("2026-11-28T00:00:00Z") });
    expect(payload).toEqual({ id: "d", user_id: USER, label: "Chrome on Windows", last_seen_at: "2026-11-28T00:00:00.000Z", offline_enabled: true });
    expect(options).toEqual({ onConflict: "id" });
  });
});

describe("account info", () => {
  it("exposes no login identity, only a short reference", () => {
    const info = toAccountInfo({ id: USER, email: "owner@vault.invalid", created_at: "2025-03-02T00:00:00Z" } as unknown as User);
    expect(info).toEqual({ id: USER, createdAt: "2025-03-02T00:00:00Z", lastSignInAt: null });
    expect(accountReference(USER)).toBe("VLT-7F0C-1F7E");
  });
});
