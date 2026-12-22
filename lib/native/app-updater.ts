import { loadNativePlugin } from "@/lib/native/bridge";
import { getNativeInfo } from "@/lib/ota/native";

export type NativeRelease = { versionName: string; versionCode: number; notes?: string; sizeBytes?: number };

export type AppUpdateErrorCode = "permission" | "network" | "untrusted" | "changed" | "busy" | "background" | "unavailable";

type AppUpdaterPlugin = {
  check(): Promise<{ release?: unknown }>;
  install(options: { versionCode: number }): Promise<void>;
  addListener(event: "progress", listener: (data: { fraction: number }) => void): Promise<{ remove(): Promise<void> }>;
};

const MESSAGES: Record<AppUpdateErrorCode, string> = {
  permission: "Allow Vault to install updates in Android settings, then try again.",
  network: "The download didn't finish. Check your connection and try again.",
  untrusted: "This update couldn't be verified, so it wasn't installed.",
  changed: "A different version is available now. Check again.",
  busy: "An update is already downloading.",
  background: "Keep Vault open until the download finishes, then try again.",
  unavailable: "The update couldn't be installed on this phone.",
};

export class AppUpdateError extends Error {
  readonly code: AppUpdateErrorCode;

  constructor(code: AppUpdateErrorCode) {
    super(MESSAGES[code]);
    this.name = "AppUpdateError";
    this.code = code;
  }
}

function toUpdateError(error: unknown): AppUpdateError {
  const code = (error as { code?: unknown } | null)?.code;
  return new AppUpdateError(typeof code === "string" && Object.hasOwn(MESSAGES, code) ? (code as AppUpdateErrorCode) : "unavailable");
}

export function newerRelease(value: unknown, installedBuild: number): NativeRelease | null {
  if (typeof value !== "object" || value === null) return null;
  const { versionName, versionCode, notes, sizeBytes } = value as Record<string, unknown>;
  if (typeof versionName !== "string" || !versionName) return null;
  if (typeof versionCode !== "number" || !Number.isSafeInteger(versionCode) || versionCode <= installedBuild) return null;
  return {
    versionName,
    versionCode,
    ...(typeof notes === "string" && notes && { notes }),
    ...(typeof sizeBytes === "number" && sizeBytes > 0 && { sizeBytes }),
  };
}

async function loadUpdater(): Promise<{ updater: AppUpdaterPlugin; build: number } | null> {
  const info = await getNativeInfo();
  if (!info) return null;
  const loaded = await loadNativePlugin<AppUpdaterPlugin>("AppUpdater");
  return loaded && { updater: loaded.plugin, build: info.build };
}

export async function checkNativeRelease(): Promise<NativeRelease | null> {
  const loaded = await loadUpdater();
  if (!loaded) return null;
  try {
    return newerRelease((await loaded.updater.check()).release, loaded.build);
  } catch (error) {
    throw toUpdateError(error);
  }
}

export async function installNativeRelease(release: NativeRelease, onProgress?: (fraction: number) => void): Promise<void> {
  const loaded = await loadUpdater();
  if (!loaded) throw new AppUpdateError("unavailable");
  const { updater } = loaded;
  const listener = onProgress ? await updater.addListener("progress", ({ fraction }) => onProgress(fraction)) : null;
  try {
    await updater.install({ versionCode: release.versionCode });
  } catch (error) {
    throw toUpdateError(error);
  } finally {
    await listener?.remove().catch(() => undefined);
  }
}
