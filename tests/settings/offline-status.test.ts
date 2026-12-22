import { describe, expect, it } from "vitest";
import { offlineReadiness, syncSummary } from "@/components/settings/offline-status";
import type { OfflineCopy } from "@/lib/sync/offline-copy";
import type { SyncStatus } from "@/lib/sync/types";

const ready = { state: "idle", pending: 0, failed: 0, offlineReady: true } as SyncStatus;
const notReady = { ...ready, offlineReady: false } as SyncStatus;
const saved: OfflineCopy = { appSaved: true, filesSaved: true, filesFailed: false };

describe("offlineReadiness", () => {
  it.each<[string, boolean, SyncStatus | null, boolean, OfflineCopy, string, string]>([
    ["turned off", false, ready, true, saved, "Off", "muted"],
    ["everything saved, online", true, ready, true, saved, "Ready", "ready"],
    ["everything saved, offline", true, ready, false, saved, "Ready", "ready"],
    ["app not saved, online", true, ready, true, { ...saved, appSaved: false }, "Preparing", "progress"],
    ["app not saved, offline", true, ready, false, { ...saved, appSaved: false }, "Not ready", "error"],
    ["files missing, online", true, ready, true, { ...saved, filesSaved: false, filesFailed: true }, "Files missing", "error"],
    ["files still saving, online", true, ready, true, { ...saved, filesSaved: false }, "Preparing", "progress"],
    ["files missing, offline", true, ready, false, { ...saved, filesSaved: false, filesFailed: true }, "Ready", "ready"],
    ["vault not saved, offline", true, notReady, false, saved, "Not ready", "error"],
    ["vault downloading", true, notReady, true, saved, "Preparing", "progress"],
    ["no sync yet", true, null, true, saved, "Preparing", "progress"],
    ["sync failed", true, { ...notReady, state: "error" } as SyncStatus, true, saved, "Not ready", "error"],
  ])("%s", (_name, enabled, status, online, copy, label, tone) => {
    expect(offlineReadiness(enabled, status, online, copy)).toMatchObject({ label, tone });
  });

  it("explains a full device instead of asking to sync again", () => {
    const status = { ...notReady, state: "error", errorCode: "local_quota" } as SyncStatus;
    expect(offlineReadiness(true, status, true, saved).description).not.toMatch(/Try syncing again/);
  });
});

describe("syncSummary", () => {
  it("covers the states before and during a sync", () => {
    expect(syncSummary(null, true)).toMatch(/after your vault is unlocked/);
    expect(syncSummary({ ...ready, state: "syncing" }, true)).toBe("Syncing…");
    expect(syncSummary(ready, true)).toBe("Not synced yet");
  });
});
