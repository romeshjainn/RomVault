// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ErrorLogEntry } from "@/lib/diagnostics/error-log";
import type { DataMigration } from "@/lib/migrations/runner";

const entry: ErrorLogEntry = { id: "e1", fingerprint: "f", at: "2026-12-01T00:00:00.000Z", firstAt: "2026-12-01T00:00:00.000Z", source: "sync", message: "Boom", stack: "at x", version: "1", count: 1 };

const mocks = vi.hoisted(() => ({
  entries: [] as unknown[],
  schema: {} as Record<string, string>,
  sms: null as Record<string, unknown> | null,
  attachments: [] as Record<string, unknown>[],
  download: vi.fn(async () => new Uint8Array(1)),
  downloadFiles: vi.fn(async () => ({ aborted: false, failures: [] })),
  engine: { cachedAttachmentIds: vi.fn(async () => new Set<string>()) },
  readSummary: vi.fn(() => ({ createdAt: "2026-12-01T00:00:00.000Z", itemCount: 3, attachmentCount: 0, attachmentBytes: 0, collections: {} })),
  vault: { preferences: {}, documents: [], vehicles: [], reminders: [], actions: { commit: vi.fn(() => true), setPreference: vi.fn() } },
  migrations: [] as DataMigration[],
}));

vi.mock("@/lib/diagnostics/error-log", async (load) => ({
  ...(await load<typeof import("@/lib/diagnostics/error-log")>()),
  listErrors: async () => mocks.entries,
  subscribeErrorLog: () => () => undefined,
}));
vi.mock("@/lib/migrations/registry", () => ({
  get DATA_MIGRATIONS() {
    return mocks.migrations;
  },
}));
vi.mock("@/lib/migrations/schema-list", () => ({ SCHEMA_PUSH_COMMAND: "push", SCHEMA_MIGRATIONS: [{ version: "1", name: "one", file: "1_one.sql" }] }));
vi.mock("@/lib/migrations/schema-status", async (load) => ({
  ...(await load<typeof import("@/lib/migrations/schema-status")>()),
  loadSchemaStatuses: async () => mocks.schema,
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/vault-store", () => ({ useVault: () => mocks.vault }));
vi.mock("@/lib/vault/session-provider", () => ({ useVaultSession: () => ({ userId: "u1" }) }));
vi.mock("@/components/money/sms-sync-provider", () => ({ useSmsSync: () => mocks.sms }));
vi.mock("@/lib/backup", async (load) => ({ ...(await load<typeof import("@/lib/backup")>()), readBackupSummary: mocks.readSummary }));
vi.mock("@/components/settings/backup-service", async (load) => ({
  ...(await load<typeof import("@/components/settings/backup-service")>()),
  fetchAttachmentRows: async () => mocks.attachments,
}));
vi.mock("@/components/settings/use-sync-engine", () => {
  const status = { state: "idle", offlineReady: true, lastSyncAt: "2999-01-01T00:00:00.000Z" };
  return { useSyncEngine: () => mocks.engine, useSyncStatus: () => status };
});
vi.mock("@/lib/sync/offline-flag", () => ({ getOfflineEnabled: () => true, subscribeOfflineEnabled: () => () => undefined }));
vi.mock("@/lib/pwa/saved-app", () => ({ isAppSaved: async () => true }));
vi.mock("@/lib/vault/keyring-cache", () => ({ createIdbKeyringCache: () => ({ get: async () => ({}) }) }));
vi.mock("@/lib/files/attachments", async (load) => ({ ...(await load<typeof import("@/lib/files/attachments")>()), downloadAttachmentCiphertext: mocks.download }));
vi.mock("@/lib/sync/offline-files", async (load) => ({ ...(await load<typeof import("@/lib/sync/offline-files")>()), downloadOfflineFiles: mocks.downloadFiles }));

const { AdvancedSection } = await import("@/components/about/advanced-section");
const { DataUpdatesSection } = await import("@/components/about/data-updates-section");
const { useSchemaStatuses } = await import("@/components/about/use-schema-statuses");
const { SmsSettings } = await import("@/components/settings/sms-settings");
const { SecurityGroup, SecurityIndex } = await import("@/components/settings/security-groups");
const { BackupRestoreDialog } = await import("@/components/settings/backup-restore-dialog");
const { OfflineCopySync } = await import("@/components/offline/offline-copy-sync");
const { getOfflineCopy, resetOfflineCopy } = await import("@/lib/sync/offline-copy");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

async function render(node: React.ReactNode) {
  await act(async () => root.render(node));
  for (let i = 0; i < 8; i++) await act(async () => await Promise.resolve());
}

const button = (text: string) => [...document.querySelectorAll("button")].find((el) => el.textContent?.trim().startsWith(text));

function connect(value: { saveData?: boolean; type?: string } | undefined) {
  Object.defineProperty(navigator, "connection", { configurable: true, value: value && Object.assign(new EventTarget(), value) });
}

beforeEach(() => {
  window.matchMedia = ((query: string) => ({ matches: query.includes("min-width"), media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
  Object.assign(mocks, { entries: [], schema: {}, sms: null, attachments: [], migrations: [] });
  mocks.vault.actions.commit.mockClear();
  mocks.vault.actions.setPreference.mockClear();
  mocks.downloadFiles.mockClear();
  mocks.readSummary.mockClear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
  connect(undefined);
  resetOfflineCopy();
});

function Advanced() {
  return <AdvancedSection schema={useSchemaStatuses()} />;
}

function DataUpdates() {
  return <DataUpdatesSection schema={useSchemaStatuses()} />;
}

describe("DataUpdatesSection", () => {
  const migration: DataMigration = {
    id: "m1",
    title: "Move entries",
    description: "Copies entries.",
    requiresSchema: /one/,
    detect: () => true,
    plan: () => [{}] as unknown as ReturnType<DataMigration["plan"]>,
  };

  it("stays hidden when nothing needs applying", async () => {
    await render(<DataUpdates />);
    expect(container.innerHTML).toBe("");
  });

  it("asks first, then applies and records the update", async () => {
    Object.assign(mocks, { migrations: [migration], schema: { "1": "applied" } });
    await render(<DataUpdates />);
    expect(container.textContent).toContain("1 update needs to be applied to your data.");
    await act(async () => button("Apply")!.click());
    expect(mocks.vault.actions.commit).not.toHaveBeenCalled();
    const confirm = [...document.querySelectorAll<HTMLButtonElement>("[role=alertdialog] button, [role=dialog] button")].find((el) => el.textContent?.trim() === "Apply")!;
    await act(async () => confirm.click());
    expect(mocks.vault.actions.commit).toHaveBeenCalledTimes(1);
    expect(mocks.vault.actions.setPreference).toHaveBeenCalledWith("migrationsApplied", [expect.objectContaining({ id: "m1" })]);
  });

  it("can't be applied before its database update, and avoids commands in the message", async () => {
    Object.assign(mocks, { migrations: [migration], schema: { "1": "pending" } });
    await render(<DataUpdates />);
    expect(button("Apply")!.disabled).toBe(true);
    expect(container.textContent).toContain("See Advanced below.");
    expect(container.textContent).not.toContain("npx");
  });
});

describe("AdvancedSection", () => {
  it("shows pending migrations and errors while closed", async () => {
    Object.assign(mocks, { entries: [entry], schema: { "1": "pending" } });
    await render(<Advanced />);
    expect(container.querySelector("details")!.open).toBe(false);
    expect(container.querySelector("summary")!.textContent).toContain("1 migration pending · 1 error");
  });

  it("describes its contents when nothing needs attention", async () => {
    mocks.schema = { "1": "applied" };
    await render(<Advanced />);
    expect(container.querySelector("summary")!.textContent).toContain("Migrations, error log and technical details");
  });

  it("opens an error in the shared detail overlay", async () => {
    mocks.entries = [entry];
    await render(<Advanced />);
    await act(async () => button("Boom")!.click());
    expect(document.querySelector("[data-slot=sheet-content]")?.textContent).toContain("at x");
  });
});

describe("SmsSettings", () => {
  it("is hidden outside the Android app", async () => {
    await render(<SmsSettings />);
    expect(container.innerHTML).toBe("");
  });

  it.each([
    ["prompt", "Turn on", "enable"],
    ["granted", "Manage in Android settings", "openSettings"],
    ["denied", "Manage in Android settings", "openSettings"],
  ])("offers the right action when access is %s", async (permission, label, action) => {
    const sms = { permission, error: null, running: false, enable: vi.fn(), openSettings: vi.fn() };
    mocks.sms = sms;
    await render(<SmsSettings />);
    act(() => button(label)!.click());
    expect(sms[action as "enable" | "openSettings"]).toHaveBeenCalledTimes(1);
  });
});

describe("SecurityIndex", () => {
  it("moves to the chosen group", async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    await render(
      <>
        <SecurityIndex />
        <SecurityGroup id="security-account">x</SecurityGroup>
      </>
    );
    act(() => container.querySelector<HTMLAnchorElement>('a[href="#security-account"]')!.click());
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(document.activeElement?.id).toBe("security-account");
  });
});

describe("BackupRestoreDialog", () => {
  async function pick(size: number) {
    const file = new File(["{}"], "big.vaultbackup");
    Object.defineProperty(file, "size", { value: size });
    Object.defineProperty(file, "text", { value: async () => "{}" });
    await render(<BackupRestoreDialog open onOpenChange={() => undefined} userId="u1" getVaultKey={vi.fn()} engine={null} />);
    const input = document.getElementById("backup-restore-file") as HTMLInputElement;
    Object.defineProperty(input, "files", { configurable: true, value: [file] });
    await act(async () => void input.dispatchEvent(new Event("change", { bubbles: true })));
  }

  it("warns before opening a large backup and still lets it through", async () => {
    await pick(300 * 1024 ** 2);
    expect(mocks.readSummary).not.toHaveBeenCalled();
    await act(async () => button("Open backup")!.click());
    expect(mocks.readSummary).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toContain("300 MB · 3 items");
  });

  it("opens a normal backup straight away", async () => {
    await pick(5 * 1024 ** 2);
    expect(mocks.readSummary).toHaveBeenCalledTimes(1);
  });
});

describe("OfflineCopySync", () => {
  const row = { id: "f1", sha256: "a".repeat(64), size_bytes: 10, deleted: false };

  it.each([{ saveData: true }, { type: "cellular" }])("leaves missing files for a manual download on %o", async (connection) => {
    connect(connection);
    mocks.attachments = [row];
    await render(<OfflineCopySync />);
    expect(mocks.downloadFiles).not.toHaveBeenCalled();
    expect(getOfflineCopy()).toMatchObject({ filesSaved: false, filesFailed: true });
  });

  it.each([undefined, { type: "wifi" }])("downloads missing files on %o", async (connection) => {
    connect(connection);
    mocks.attachments = [row];
    await render(<OfflineCopySync />);
    expect(mocks.downloadFiles).toHaveBeenCalledTimes(1);
    expect(getOfflineCopy()).toMatchObject({ filesSaved: true, filesFailed: false });
  });
});
