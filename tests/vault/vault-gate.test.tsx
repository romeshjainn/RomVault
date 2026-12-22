// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KEYRING_CHECK_MIN_GAP_MS } from "@/lib/vault/keyring-watch";
import { createMemoryRepo, fastKdfParams, NEW_PASSWORD, PASSWORD, USER_ID, type MemoryRepo } from "./fixtures";

const state = vi.hoisted(() => ({ repo: null as MemoryRepo | null, canReset: false, resets: [] as FormData[], resetResult: "success" }));

vi.mock("@/app/(auth)/actions", () => ({ signOut: async () => undefined, getLoginParams: async () => ({ mode: "legacy" }) }));
vi.mock("@/app/(app)/settings/actions", () => ({
  changeAccountPassword: async () => ({ status: "idle" }),
  canResetAccountPassword: async () => state.canReset,
  resetAccountPassword: async (form: FormData) => {
    state.resets.push(form);
    return { status: state.resetResult };
  },
}));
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
vi.mock("@/lib/crypto/kdf", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/crypto/kdf")>()),
  defaultKdfParams: () => fastKdfParams(),
}));

const { VaultGate } = await import("@/components/lock/vault-gate");
const { useVaultSession } = await import("@/lib/vault/session-provider");

function ChangeButton() {
  const session = useVaultSession();
  return (
    <button type="button" onClick={() => void session.changeMasterPassword(PASSWORD, NEW_PASSWORD).catch(() => undefined)}>
      Change it
    </button>
  );
}

async function seedVault() {
  const { createVaultSessionCore } = await import("@/lib/vault/session-core");
  const { createAttemptLimiter } = await import("@/lib/vault/backoff");
  const core = createVaultSessionCore({ userId: USER_ID, repo: state.repo!, limiter: createAttemptLimiter(), kdfParams: fastKdfParams });
  await core.load();
  await core.setup(PASSWORD);
  return core;
}

async function unlockThroughGate(password: string) {
  await act(async () => setValue(byId("unlock-password"), password));
  await act(async () => button("Unlock").click());
}

let container: HTMLDivElement;
let root: Root;

function setValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function byId<T extends HTMLElement = HTMLInputElement>(id: string) {
  const el = container.querySelector<T>(`#${id}`);
  if (!el) throw new Error(`missing #${id}`);
  return el;
}

function button(text: string) {
  const el = [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
  if (!el) throw new Error(`missing button ${text}`);
  return el;
}

async function until(check: () => boolean) {
  await vi.waitFor(
    async () => {
      await act(async () => {});
      if (!check()) throw new Error("not yet");
    },
    { timeout: 20_000, interval: 50 },
  );
}

const text = () => container.textContent ?? "";

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  state.repo = createMemoryRepo();
  state.canReset = false;
  state.resets = [];
  state.resetResult = "success";
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe("VaultGate", () => {
  it("walks setup → recovery key → confirm → app, then locks and unlocks", async () => {
    await act(async () =>
      root.render(
        <VaultGate userId={USER_ID}>
          <p>Secret app content</p>
        </VaultGate>,
      ),
    );
    await until(() => text().includes("Create your master password"));
    expect(text()).not.toContain("Secret app content");

    await act(async () => {
      setValue(byId("setup-master-password"), PASSWORD);
      setValue(byId("setup-master-confirm"), "mismatch-Password-1");
    });
    await act(async () => button("Create vault").click());
    expect(text()).toContain("Passwords don't match.");
    expect(state.repo!.calls.create).toBe(0);

    await act(async () => setValue(byId("setup-master-confirm"), PASSWORD));
    await act(async () => button("Create vault").click());
    await until(() => text().includes("Save your recovery key"));
    expect(text()).not.toContain("Secret app content");
    const groups = [...container.querySelectorAll("ol li")].map((li) => li.lastChild?.textContent ?? "");
    expect(groups).toHaveLength(14);

    await act(async () => button("I've saved it").click());
    const label = container.querySelector("label[for='recovery-confirm']")!.textContent!;
    const index = Number(label.replace(/\D/g, "")) - 1;
    await act(async () => setValue(byId("recovery-confirm"), "ZZZZ"));
    await act(async () => button("Finish").click());
    expect(text()).toContain("That doesn't match");
    await act(async () => setValue(byId("recovery-confirm"), groups[index].toLowerCase()));
    await act(async () => button("Finish").click());
    await until(() => text().includes("Secret app content"));
  });

  it("shows the lock screen, rejects a wrong password with a countdown, then unlocks", async () => {
    const seeded = await (async () => {
      const { createVaultSessionCore } = await import("@/lib/vault/session-core");
      const { createAttemptLimiter } = await import("@/lib/vault/backoff");
      const core = createVaultSessionCore({
        userId: USER_ID,
        repo: state.repo!,
        limiter: createAttemptLimiter(),
        kdfParams: fastKdfParams,
      });
      await core.load();
      await core.setup(PASSWORD);
      core.dispose();
      return state.repo!;
    })();
    expect(seeded.record).not.toBeNull();

    await act(async () =>
      root.render(
        <VaultGate userId={USER_ID}>
          <p>Secret app content</p>
        </VaultGate>,
      ),
    );
    await until(() => text().includes("Vault is locked"));
    await act(async () => setValue(byId("unlock-password"), "Wrong-Password-99!"));
    await act(async () => button("Unlock").click());
    await until(() => text().includes("Incorrect master password."));
    expect(text()).toMatch(/Try again in \ds/);
    expect(byId("unlock-password").value).toBe("");

    await until(() => !/Try again in/.test(text()));
    await act(async () => setValue(byId("unlock-password"), PASSWORD));
    await act(async () => button("Unlock").click());
    await until(() => text().includes("Secret app content"));
  });

  it("offers the recovery flow from the lock screen", async () => {
    state.repo!.record = null;
    const { createVaultSessionCore } = await import("@/lib/vault/session-core");
    const { createAttemptLimiter } = await import("@/lib/vault/backoff");
    const core = createVaultSessionCore({ userId: USER_ID, repo: state.repo!, limiter: createAttemptLimiter(), kdfParams: fastKdfParams });
    await core.load();
    const { recoveryKey } = await core.setup(PASSWORD);
    core.dispose();

    await act(async () =>
      root.render(
        <VaultGate userId={USER_ID}>
          <p>Secret app content</p>
        </VaultGate>,
      ),
    );
    await until(() => text().includes("Vault is locked"));
    await act(async () => button("Forgot master password?").click());
    expect(text()).toContain("Reset master password");
    await act(async () => {
      setValue(byId("recovery-key"), recoveryKey);
      setValue(byId("recovery-master-password"), "Brand-New-Password-5!");
      setValue(byId("recovery-master-confirm"), "Brand-New-Password-5!");
    });
    await act(async () => button("Reset and unlock").click());
    await until(() => text().includes("Save your new recovery key"));
    expect(text()).not.toContain("Secret app content");
  });

  async function resetFromLockScreen() {
    const { createVaultSessionCore } = await import("@/lib/vault/session-core");
    const { createAttemptLimiter } = await import("@/lib/vault/backoff");
    const core = createVaultSessionCore({ userId: USER_ID, repo: state.repo!, limiter: createAttemptLimiter(), kdfParams: fastKdfParams });
    await core.load();
    const { recoveryKey } = await core.setup(PASSWORD);
    const { vaultProof } = await import("@/lib/recovery/remote-crypto");
    const proof = await vaultProof(await core.confirmVaultKey(PASSWORD));
    core.dispose();
    await act(async () =>
      root.render(
        <VaultGate userId={USER_ID}>
          <p>Secret app content</p>
        </VaultGate>,
      ),
    );
    await until(() => text().includes("Vault is locked"));
    await act(async () => button("Forgot master password?").click());
    await act(async () => {
      setValue(byId("recovery-key"), recoveryKey);
      setValue(byId("recovery-master-password"), NEW_PASSWORD);
      setValue(byId("recovery-master-confirm"), NEW_PASSWORD);
    });
    await act(async () => button("Reset and unlock").click());
    await until(() => text().includes("Save your new recovery key"));
    return proof;
  }

  async function confirmKey() {
    const groups = [...container.querySelectorAll("ol li")].map((li) => li.lastChild?.textContent ?? "");
    await act(async () => button("I've saved it").click());
    const index = Number(container.querySelector("label[for='recovery-confirm']")!.textContent!.replace(/\D/g, "")) - 1;
    await act(async () => setValue(byId("recovery-confirm"), groups[index]));
    await act(async () => button("Finish").click());
    await until(() => text().includes("Secret app content"));
  }

  it("also resets the sign-in password with a vault proof when remote recovery is set up", async () => {
    state.canReset = true;
    const proof = await resetFromLockScreen();
    expect(text()).not.toContain("Sign-in still uses your old password");
    await confirmKey();
    expect(state.resets).toHaveLength(1);
    expect(state.resets[0].get("proof")).toBe(proof);
    expect(String(state.resets[0].get("password"))).toMatch(/^Vk1/);
    expect([...state.resets[0].values()].join()).not.toContain(NEW_PASSWORD);
  });

  it("warns that sign-in keeps the old password when there is no proof to check", async () => {
    await resetFromLockScreen();
    await until(() => text().includes("Sign-in still uses your old password"));
    await confirmKey();
    expect(state.resets).toHaveLength(0);
  });

  it("locks after a master password change and only accepts the new password", async () => {
    (await seedVault()).dispose();
    await act(async () =>
      root.render(
        <VaultGate userId={USER_ID}>
          <p>Secret app content</p>
          <ChangeButton />
        </VaultGate>,
      ),
    );
    await until(() => text().includes("Vault is locked"));
    await unlockThroughGate(PASSWORD);
    await until(() => text().includes("Secret app content"));
    await act(async () => button("Change it").click());
    await until(() => text().includes("Master password changed"));
    expect(text()).not.toContain("Secret app content");
    expect(text()).toContain("Enter your new master password to continue.");

    await unlockThroughGate(PASSWORD);
    await until(() => text().includes("Incorrect master password."));
    await until(() => !/Try again in/.test(text()));
    await unlockThroughGate(NEW_PASSWORD);
    await until(() => text().includes("Secret app content"));
  });

  it("locks a stale session on a later focus after the password changed on another device", async () => {
    const other = await seedVault();
    await act(async () =>
      root.render(
        <VaultGate userId={USER_ID}>
          <p>Secret app content</p>
        </VaultGate>,
      ),
    );
    await until(() => text().includes("Vault is locked"));
    await unlockThroughGate(PASSWORD);
    await until(() => text().includes("Secret app content"));

    await other.changeMasterPassword(PASSWORD, NEW_PASSWORD);
    other.dispose();
    const realNow = Date.now;
    const later = vi.spyOn(Date, "now").mockImplementation(() => realNow() + KEYRING_CHECK_MIN_GAP_MS);
    await act(async () => window.dispatchEvent(new Event("focus")));
    later.mockRestore();
    await until(() => text().includes("Your Master Password was changed on another device"));
    expect(text()).not.toContain("Secret app content");
    await unlockThroughGate(NEW_PASSWORD);
    await until(() => text().includes("Secret app content"));
  });
});
