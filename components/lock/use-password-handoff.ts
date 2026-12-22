"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { canResetAccountPassword, changeAccountPassword, resetAccountPassword } from "@/app/(app)/settings/actions";
import { initialSettingsActionState } from "@/app/(app)/settings/_lib/account-schemas";
import { createLoginVerifier, rememberDerivedLogin } from "@/lib/auth/login-verifier";
import {
  clearPasswordHandoff,
  heldLoginState,
  isPasswordHandoffReady,
  subscribePasswordHandoff,
  takeHandoffPassword,
  takeOutdatedLoginSecret,
} from "@/lib/auth/password-handoff";
import { markSigningOut } from "@/lib/auth/session-signal";
import { vaultProof } from "@/lib/recovery/remote-crypto";
import { createClient } from "@/lib/supabase/client";
import { isVaultSessionError } from "@/lib/vault/errors";
import { useVaultSession } from "@/lib/vault/session-provider";
import { endClientSession } from "@/components/auth/end-client-session";

export type AlignOutcome = "ok" | "failed" | "signed-out";

export type LoginAfterReset = "checking" | "current" | "pending" | "old";

export async function loginAfterReset(password: string): Promise<LoginAfterReset> {
  const held = heldLoginState(password);
  if (held !== "unknown") return held === "current" ? "current" : "pending";
  try {
    return (await canResetAccountPassword()) ? "pending" : "old";
  } catch {
    return "pending";
  }
}

let aligning: Promise<AlignOutcome> | null = null;

async function saveLogin(password: string, submit: (form: FormData) => ReturnType<typeof resetAccountPassword>): Promise<AlignOutcome> {
  markSigningOut();
  try {
    const { verifier, kdf } = await createLoginVerifier(password);
    const form = new FormData();
    form.set("password", verifier);
    form.set("loginKdf", JSON.stringify(kdf));
    const result = await submit(form);
    if (result.status !== "success") return "failed";
    rememberDerivedLogin();
    return result.signedOut ? "signed-out" : "ok";
  } catch {
    return "failed";
  } finally {
    markSigningOut(false);
  }
}

export function alignLoginPassword(password: string, secret: string): Promise<AlignOutcome> {
  return trackAlign(
    saveLogin(password, (form) => {
      form.set("currentPassword", secret);
      return changeAccountPassword(initialSettingsActionState, form);
    }),
  );
}

export function resetLoginPassword(password: string, vaultKey: CryptoKey): Promise<AlignOutcome> {
  return trackAlign(
    vaultProof(vaultKey).then(
      (proof) =>
        saveLogin(password, (form) => {
          form.set("proof", proof);
          return resetAccountPassword(form);
        }),
      () => "failed" as const,
    ),
  );
}

function trackAlign(outcome: Promise<AlignOutcome>): Promise<AlignOutcome> {
  const run = outcome.finally(() => {
    if (aligning === run) aligning = null;
  });
  aligning = run;
  return run;
}

export const OLD_LOGIN_HELP =
  "Your new master password opens your vault but doesn't sign you in yet. The next time you sign in, use the old password, then unlock with the new one. Vault then makes it your only password. If you've forgotten the old one, stay signed in and export a backup from Settings.";

type SetupHandlers = {
  onStart: () => void;
  onCreated: (recoveryKey: string, password: string) => void;
  onFailed: () => void;
};

export function usePasswordHandoff() {
  const { userId, status, unlock, setup, onLock, lockAndWipe, confirmVaultKey } = useVaultSession();
  const ready = useSyncExternalStore(subscribePasswordHandoff, isPasswordHandoffReady, () => false);
  const [holding, setHolding] = useState(false);
  const [attempting, setAttempting] = useState(false);
  const [mismatch, setMismatch] = useState(false);

  useEffect(
    () =>
      onLock(() => {
        clearPasswordHandoff();
        setMismatch(false);
      }),
    [onLock],
  );

  const begin = useCallback(async () => {
    setHolding(true);
    await aligning;
  }, []);

  const cancel = useCallback(() => setHolding(false), []);

  const complete = useCallback(
    async (password: string, resetLogin = false) => {
      setMismatch(false);
      const secret = takeOutdatedLoginSecret(password);
      if (secret || resetLogin) {
        setHolding(true);
        const outcome = secret
          ? await alignLoginPassword(password, secret)
          : await confirmVaultKey(password).then(
              (vaultKey) => resetLoginPassword(password, vaultKey),
              () => "failed" as const,
            );
        if (outcome === "signed-out") {
          await endClientSession({
            reason: "password-changed",
            userId,
            supabase: createClient(),
            lock: () => void lockAndWipe().catch(() => undefined),
          });
        } else if (outcome === "ok") {
          toast.success("You now have one password", { description: "From now on, sign in with your master password." });
        } else if (resetLogin) {
          toast.error("Sign-in still uses your old password", { description: OLD_LOGIN_HELP, duration: 30_000 });
        } else {
          toast.error("Your sign-in password is still separate", {
            description: "Vault will try to combine it with your master password the next time you sign in.",
          });
        }
      }
      setHolding(false);
    },
    [userId, lockAndWipe, confirmVaultKey],
  );

  const attempt = useCallback(
    async (handlers: SetupHandlers) => {
      const password = takeHandoffPassword();
      if (!password) return;
      setAttempting(true);
      try {
        if (status === "needs-setup") {
          handlers.onStart();
          try {
            const { recoveryKey } = await setup(password);
            handlers.onCreated(recoveryKey, password);
          } catch {
            handlers.onFailed();
          }
          return;
        }
        await begin();
        await unlock(password);
        await complete(password);
      } catch (error) {
        if (isVaultSessionError(error) && error.code === "wrong_password") setMismatch(true);
        cancel();
      } finally {
        setAttempting(false);
      }
    },
    [status, setup, unlock, begin, complete, cancel],
  );

  return { waiting: ready || attempting, ready, holding, mismatch, begin, cancel, complete, attempt };
}
