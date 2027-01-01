import { fromBase64Url, toBase64Url } from "@/lib/crypto/encoding";
import { isNativeAndroid } from "@/lib/sms/native";
import { parseKeyringRecord, type KeyringRecord } from "./keyring";

export type BiometricErrorCode = "cancelled" | "lockout" | "unavailable" | "invalidated" | "keys_changed" | "not_enrolled" | "failed";

export class BiometricError extends Error {
  readonly code: BiometricErrorCode;

  constructor(code: BiometricErrorCode) {
    super(biometricMessage(code));
    this.name = "BiometricError";
    this.code = code;
  }
}

export function biometricMessage(code: BiometricErrorCode): string {
  switch (code) {
    case "lockout":
      return "Too many failed attempts. Use your master password.";
    case "unavailable":
      return "Biometric unlock isn't available on this device.";
    case "invalidated":
      return "Your fingerprints changed. Enter your master password to turn biometric unlock back on.";
    case "keys_changed":
      return "Your vault keys changed, so biometric unlock was turned off. Enter your master password, then turn it back on in Settings.";
    case "not_enrolled":
      return "Biometric unlock isn't set up.";
    case "cancelled":
      return "";
    default:
      return "Biometric unlock failed. Use your master password.";
  }
}

export type BiometricStore = {
  isAvailable(): Promise<boolean>;
  isEnrolled(userId: string): Promise<boolean>;
  enroll(userId: string, secret: Uint8Array, keyring: KeyringRecord): Promise<void>;
  readKeyring(userId: string): Promise<KeyringRecord | null>;
  unlock(userId: string): Promise<Uint8Array<ArrayBuffer>>;
  clear(userId: string): Promise<void>;
};

type BiometricPlugin = {
  isAvailable(): Promise<{ available: boolean }>;
  isEnrolled(options: { userId: string }): Promise<{ enrolled: boolean }>;
  enroll(options: { userId: string; secret: string; meta: string }): Promise<void>;
  readMeta(options: { userId: string }): Promise<{ meta: string | null }>;
  unlock(options: { userId: string }): Promise<{ secret: string }>;
  clear(options: { userId: string }): Promise<void>;
};

const CODES: readonly BiometricErrorCode[] = ["cancelled", "lockout", "unavailable", "invalidated", "not_enrolled"];

function toBiometricError(error: unknown): BiometricError {
  if (error instanceof BiometricError) return error;
  const code = (error as { code?: unknown } | null)?.code;
  return new BiometricError(CODES.find((known) => known === code) ?? "failed");
}

let plugin: Promise<{ native: BiometricPlugin }> | null = null;

function loadPlugin(): Promise<{ native: BiometricPlugin }> {
  if (!plugin) {
    plugin = import("@capacitor/core").then(({ registerPlugin }) => ({ native: registerPlugin<BiometricPlugin>("BiometricVault") }));
    plugin.catch(() => {
      plugin = null;
    });
  }
  return plugin;
}

async function call<T>(run: (native: BiometricPlugin) => Promise<T>): Promise<T> {
  try {
    const { native } = await loadPlugin();
    return await run(native);
  } catch (error) {
    throw toBiometricError(error);
  }
}

export function createNativeBiometricStore(): BiometricStore | null {
  if (!isNativeAndroid()) return null;
  return {
    async isAvailable() {
      try {
        return (await call((native) => native.isAvailable())).available;
      } catch {
        return false;
      }
    },
    async isEnrolled(userId) {
      try {
        return (await call((native) => native.isEnrolled({ userId }))).enrolled;
      } catch {
        return false;
      }
    },
    enroll: (userId, secret, keyring) =>
      call((native) => native.enroll({ userId, secret: toBase64Url(secret), meta: JSON.stringify(keyring) })),
    async readKeyring(userId) {
      try {
        const { meta } = await call((native) => native.readMeta({ userId }));
        return meta ? parseKeyringRecord(JSON.parse(meta)) : null;
      } catch {
        return null;
      }
    },
    async unlock(userId) {
      const { secret } = await call((native) => native.unlock({ userId }));
      return fromBase64Url(secret);
    },
    async clear(userId) {
      try {
        await call((native) => native.clear({ userId }));
      } catch {}
    },
  };
}
