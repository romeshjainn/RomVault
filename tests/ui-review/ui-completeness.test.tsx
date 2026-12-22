// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DocumentFile } from "@/lib/types";
import type { SyncStatus } from "@/lib/sync/types";

const mocks = vi.hoisted(() => ({
  context: { userId: "u1" as string | null, vaultKey: {} as CryptoKey | null, supabase: {} },
  download: vi.fn(),
  saved: [] as string[],
  toasts: [] as { kind: string; message: string }[],
  options: undefined as { description?: string; action?: { label: string; onClick: () => void } } | undefined,
  sync: {
    phase: "ready" as "ready" | "loading" | "error",
    status: { state: "idle", pending: 0, failed: 0 } as unknown as SyncStatus,
    undecryptable: 0,
    syncNow: vi.fn(async () => undefined),
  },
}));

vi.mock("sonner", () => {
  const record = (kind: string) => (message: string, options?: typeof mocks.options) => {
    mocks.options = options;
    mocks.toasts.push({ kind, message });
    return "t";
  };
  return { toast: Object.assign(record("default"), { success: record("success"), error: record("error"), loading: record("loading") }) };
});

vi.mock("@/components/files/use-files-context", () => ({ useFilesContext: () => mocks.context }));

vi.mock("@/lib/files/attachments", () => ({
  downloadAttachment: (args: { attachment: { id: string } }) => mocks.download(args),
  attachmentBlob: () => new Blob(["x"]),
}));

vi.mock("@/components/files/save-file", () => ({
  saveObjectUrl: (_url: string, name: string) => mocks.saved.push(name),
}));

vi.mock("@/lib/vault-store", () => ({ useVaultSync: () => mocks.sync }));

vi.mock("@/components/layout/sync-status", () => ({
  SyncStatus: ({ onRetry }: { onRetry: () => unknown }) => (
    <button type="button" onClick={() => void onRetry()}>
      sync
    </button>
  ),
}));

const { useDownloadFiles } = await import("@/components/files/use-download-files");
const { VaultSyncIndicator } = await import("@/components/layout/vault-sync-indicator");

function storedFile(id: string, name: string): DocumentFile {
  return {
    id,
    name,
    kind: "pdf",
    sizeKb: 1,
    mime: "application/pdf",
    sizeBytes: 10,
    sha256: "a".repeat(64),
    wrappedKey: { v: 1, iv: "aaaaaaaaaaaaaaaa", ct: "bbbbbbbbbbbbbbbbbbbbbb" },
  };
}

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  mocks.download.mockReset();
  mocks.saved.length = 0;
  mocks.toasts.length = 0;
  mocks.context = { userId: "u1", vaultKey: {} as CryptoKey, supabase: {} };
  mocks.sync.phase = "ready";
  mocks.sync.undecryptable = 0;
  mocks.sync.syncNow = vi.fn(async () => undefined);
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function renderDownloader(): (files: DocumentFile[]) => Promise<void> {
  let fn: ((files: DocumentFile[]) => Promise<void>) | null = null;
  function Probe() {
    fn = useDownloadFiles();
    return null;
  }
  act(() => root.render(<Probe />));
  if (!fn) throw new Error("hook not rendered");
  return fn;
}

describe("useDownloadFiles", () => {
  it("decrypts and saves every stored file", async () => {
    mocks.download.mockResolvedValue({ bytes: new Uint8Array(1), mime: "application/pdf", kind: "pdf" });
    const download = renderDownloader();
    await download([storedFile("f1", "rc.pdf"), storedFile("f2", "insurance.pdf")]);
    expect(mocks.download).toHaveBeenCalledTimes(2);
    expect(mocks.saved).toEqual(["rc.pdf", "insurance.pdf"]);
    expect(mocks.toasts.at(-1)).toEqual({ kind: "success", message: "Saved 2 files" });
  });

  it("reports partial failures instead of claiming success", async () => {
    mocks.download.mockResolvedValueOnce({ bytes: new Uint8Array(1), mime: "application/pdf", kind: "pdf" });
    mocks.download.mockRejectedValueOnce(new Error("network"));
    const download = renderDownloader();
    await download([storedFile("f1", "a.pdf"), storedFile("f2", "b.pdf")]);
    expect(mocks.saved).toEqual(["a.pdf"]);
    expect(mocks.toasts.at(-1)).toEqual({ kind: "error", message: "Saved 1 of 2 files" });
    expect(mocks.options?.description).toContain("b.pdf:");

    mocks.download.mockResolvedValueOnce({ bytes: new Uint8Array(1), mime: "application/pdf", kind: "pdf" });
    mocks.options?.action?.onClick();
    await vi.waitFor(() => expect(mocks.saved).toEqual(["a.pdf", "b.pdf"]));
  });

  it("refuses when locked and when nothing is uploaded", async () => {
    const download = renderDownloader();
    await download([{ id: "legacy", name: "old.pdf", kind: "pdf", sizeKb: 1 }]);
    expect(mocks.toasts.at(-1)?.message).toBe("No files to download");
    mocks.context = { userId: "u1", vaultKey: null, supabase: {} };
    const lockedDownload = renderDownloader();
    await lockedDownload([storedFile("f1", "a.pdf")]);
    expect(mocks.toasts.at(-1)?.message).toBe("Unlock your vault to download");
    expect(mocks.download).not.toHaveBeenCalled();
  });
});

describe("VaultSyncIndicator", () => {
  it("renders only once the vault is ready", () => {
    mocks.sync.phase = "loading";
    act(() => root.render(<VaultSyncIndicator />));
    expect(container.textContent).toBe("");
    mocks.sync.phase = "ready";
    act(() => root.render(<VaultSyncIndicator key="ready" />));
    expect(container.textContent).toBe("sync");
  });

  it("surfaces a failed manual sync instead of an unhandled rejection", async () => {
    mocks.sync.syncNow = vi.fn(async () => {
      throw new Error("boom");
    });
    act(() => root.render(<VaultSyncIndicator />));
    await act(async () => {
      container.querySelector("button")?.click();
      await Promise.resolve();
    });
    expect(mocks.toasts).toContainEqual({ kind: "error", message: "Sync didn't finish" });
  });

  it("announces undecryptable items once per increase", () => {
    mocks.sync.undecryptable = 2;
    act(() => root.render(<VaultSyncIndicator />));
    act(() => root.render(<VaultSyncIndicator />));
    expect(mocks.toasts.filter((t) => t.kind === "error")).toEqual([{ kind: "error", message: "2 items couldn't be decrypted" }]);
  });
});

describe("no fake data or inert actions remain in the app UI", () => {
  const ROOTS = ["components", "app/(app)", "lib"];
  const files = ROOTS.flatMap(function walk(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return walk(path);
      return /\.(ts|tsx)$/.test(name) ? [path] : [];
    });
  });

  const FORBIDDEN: [string, RegExp][] = [
    ["fake share host", /vault\.link/],
    ["mock data import", /@\/lib\/mock\//],
    ["fixed page-load clock", /\b(?:NOW|TODAY)\b.*from "@\/lib\/format"|export const (?:NOW|TODAY)\b/],
    ["fake IFSC lookup", /mockBranch/],
    ["fake card scan", /scannedSample|CardScanButton/],
    ["toast-only download", /onSelect=\{\(\) => toast\.success\(`Downloading/],
    ["leftover markers", /\b(?:TODO|FIXME)\b/],
  ];

  it.each(FORBIDDEN)("has no %s", (_label, pattern) => {
    const hits = files.filter((file) => pattern.test(readFileSync(file, "utf8"))).map((file) => relative(".", file));
    expect(hits).toEqual([]);
  });

  it("mounts the sync indicator and PWA controller in the app shell", () => {
    expect(readFileSync("components/layout/top-bar.tsx", "utf8")).toMatch(/<VaultSyncIndicator \/>/);
    expect(readFileSync("app/(app)/layout.tsx", "utf8")).toMatch(/<PwaController \/>/);
  });
});
