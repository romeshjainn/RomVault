// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearPasswordHandoff, holdPasswordHandoff } from "@/lib/auth/password-handoff";
import type { BiometricStore } from "@/lib/vault/biometric-store";
import type { KeyringRecord } from "@/lib/vault/keyring";
import { createMemoryRepo, fastKdfParams, makeCore, NEW_PASSWORD, PASSWORD, USER_ID, type MemoryRepo } from "./fixtures";

type FakeBiometric = BiometricStore & { prompts: number };

const state = vi.hoisted(() => ({ repo: null as MemoryRepo | null, biometric: null as BiometricStore | null }));

vi.mock("@/app/(auth)/actions", () => ({ signOut: async () => undefined, getLoginParams: async () => ({ mode: "legacy" }) }));
vi.mock("@/app/(app)/settings/actions", () => ({ changeAccountPassword: async () => ({ status: "idle" }) }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
      getUser: async () => ({ data: { user: { id: "user" } }, error: null }),
    },
  }),
}));
vi.mock("@/lib/vault/keyring", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/vault/keyring")>()),
  createSupabaseKeyringRepo: () => state.repo,
}));
vi.mock("@/lib/vault/passkey-store", () => ({ createPasskeyBiometricStore: () => state.biometric }));
vi.mock("@/lib/crypto/kdf", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/crypto/kdf")>()),
  defaultKdfParams: () => fastKdfParams(),
}));

const { VaultGate } = await import("@/components/lock/vault-gate");
const { useVaultSession } = await import("@/lib/vault/session-provider");

function fakeBiometric(): FakeBiometric {
  let saved: { secret: Uint8Array; keyring: KeyringRecord } | null = null;
  const store: FakeBiometric = {
    prompts: 0,
    isAvailable: async () => true,
    isEnrolled: async () => saved !== null,
    async enroll(_userId, secret, keyring) {
      saved = { secret: secret.slice(), keyring: structuredClone(keyring) };
    },
    readKeyring: async () => (saved ? structuredClone(saved.keyring) : null),
    async unlock() {
      store.prompts++;
      return Uint8Array.from(saved!.secret);
    },
    async clear() {
      saved = null;
    },
  };
  return store;
}

function Inside() {
  const session = useVaultSession();
  return (
    <>
      <p>Secret app content</p>
      <button type="button" onClick={() => session.lock()}>
        Lock it
      </button>
      <button type="button" onClick={() => void session.regenerateRecoveryKey(PASSWORD)}>
        New recovery key
      </button>
    </>
  );
}

let container: HTMLDivElement;
let root: Root;
let biometric: FakeBiometric;

const text = () => container.textContent ?? "";

function button(label: string) {
  const found = [...container.querySelectorAll("button")].find((el) => el.textContent?.trim() === label);
  if (!found) throw new Error(`missing button ${label}`);
  return found;
}

async function click(label: string) {
  await act(async () => button(label).click());
}

async function settle() {
  await act(async () => await new Promise((resolve) => setTimeout(resolve, 50)));
}

async function until(check: () => boolean) {
  await vi.waitFor(
    async () => {
      await act(async () => {});
      if (!check()) throw new Error("not yet");
    },
    { timeout: 20_000, interval: 25 },
  );
}

function setVisibility(value: DocumentVisibilityState) {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(value);
}

async function enrolledVault() {
  const { core } = makeCore({ repo: state.repo!, biometric });
  await core.load();
  await core.setup(PASSWORD);
  await core.enableBiometric(PASSWORD);
  return core;
}

async function openGate() {
  await act(async () =>
    root.render(
      <VaultGate userId={USER_ID}>
        <Inside />
      </VaultGate>,
    ),
  );
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  localStorage.setItem("vault:biometric", "1");
  clearPasswordHandoff();
  state.repo = createMemoryRepo();
  biometric = fakeBiometric();
  state.biometric = biometric;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  clearPasswordHandoff();
  vi.restoreAllMocks();
});

describe("one prompt per lock event", () => {
  it("prompts once to open, and once more only after the next lock", async () => {
    (await enrolledVault()).dispose();
    await openGate();
    await until(() => text().includes("Secret app content"));
    await settle();
    expect(biometric.prompts).toBe(1);

    await click("Lock it");
    await until(() => biometric.prompts === 2 && text().includes("Secret app content"));
    await settle();
    expect(biometric.prompts).toBe(2);
  });

  it("doesn't prompt again when the lock screen remounts after the recovery screen", async () => {
    (await enrolledVault()).dispose();
    biometric.unlock = async () => {
      biometric.prompts++;
      const { BiometricError } = await import("@/lib/vault/biometric-store");
      throw new BiometricError("cancelled");
    };
    await openGate();
    await until(() => biometric.prompts === 1);
    await click("Forgot master password?");
    await click("Back to unlock");
    await settle();
    expect(text()).toContain("Vault is locked");
    expect(biometric.prompts).toBe(1);
    expect(button("Use biometrics")).toBeTruthy();
  });

  it("shares one prompt when biometrics is tapped while one is already open", async () => {
    (await enrolledVault()).dispose();
    const unlock = biometric.unlock;
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    biometric.unlock = async (userId) => {
      const secret = await unlock(userId);
      await held;
      return secret;
    };
    await openGate();
    await until(() => biometric.prompts === 1);
    await click("Use biometrics");
    await settle();
    expect(biometric.prompts).toBe(1);
    release();
    await until(() => text().includes("Secret app content"));
  });

  it("asks only for the new password when it was changed on another device", async () => {
    const other = await enrolledVault();
    const saved = await biometric.readKeyring(USER_ID);
    const secret = await biometric.unlock(USER_ID);
    await other.changeMasterPassword(PASSWORD, NEW_PASSWORD);
    other.dispose();
    await biometric.enroll(USER_ID, secret, saved!);
    biometric.prompts = 0;
    const load = state.repo!.load.bind(state.repo!);
    state.repo!.load = async (userId) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      return load(userId);
    };

    await openGate();
    await until(() => text().includes("changed on another device"));
    await settle();
    expect(biometric.prompts).toBe(0);
    expect(text()).not.toContain("Secret app content");
  });

  it("keeps biometric unlock working after a new recovery key", async () => {
    (await enrolledVault()).dispose();
    await openGate();
    await until(() => text().includes("Secret app content"));
    const before = state.repo!.calls.update;
    await click("New recovery key");
    await until(() => state.repo!.calls.update === before + 1);
    await settle();
    await click("Lock it");
    await until(() => biometric.prompts === 2 && text().includes("Secret app content"));
  });

  it("says why biometrics is off when the new key wasn't confirmed, and doesn't prompt", async () => {
    (await enrolledVault()).dispose();
    await openGate();
    await until(() => text().includes("Secret app content"));
    biometric.enroll = async () => {
      throw new Error("cancelled");
    };
    await click("New recovery key");
    await until(() => state.repo!.calls.update === 1);
    await settle();
    await click("Lock it");
    await until(() => text().includes("Biometric unlock is off"));
    await settle();
    expect(biometric.prompts).toBe(1);
  });

  it("keeps biometric unlock after a password change on this device", async () => {
    const core = await enrolledVault();
    await core.changeMasterPassword(PASSWORD, NEW_PASSWORD);
    await settle();
    expect(core.getState().status).toBe("locked");
    expect(await core.biometricStatus()).toBe("on");
    await core.unlockWithBiometric();
    expect(core.getState().status).toBe("unlocked");
    core.dispose();
  });

  it("waits until the app is visible before prompting", async () => {
    (await enrolledVault()).dispose();
    setVisibility("hidden");
    await openGate();
    await until(() => text().includes("Vault is locked"));
    await settle();
    expect(biometric.prompts).toBe(0);
    setVisibility("visible");
    await act(async () => document.dispatchEvent(new Event("visibilitychange")));
    await until(() => text().includes("Secret app content"));
    expect(biometric.prompts).toBe(1);
  });

  it("doesn't add a fingerprint prompt after a sign-in password that didn't open the vault", async () => {
    (await enrolledVault()).dispose();
    holdPasswordHandoff({ password: NEW_PASSWORD, secret: NEW_PASSWORD, derived: false });
    await openGate();
    await until(() => text().includes("doesn't open your vault"));
    await settle();
    expect(biometric.prompts).toBe(0);
    expect(button("Use biometrics")).toBeTruthy();
  });

  it("never opens the vault on its own after a sign-in with the right password", async () => {
    (await enrolledVault()).dispose();
    holdPasswordHandoff({ password: PASSWORD, secret: PASSWORD, derived: true });
    await openGate();
    await until(() => text().includes("Secret app content"));
    await settle();
    expect(biometric.prompts).toBe(0);
  });
});
