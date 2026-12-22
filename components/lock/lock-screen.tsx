"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CloudOff, Fingerprint, Loader2, Timer } from "lucide-react";
import { BiometricError, biometricMessage } from "@/lib/vault/biometric-store";
import { useVaultSession } from "@/lib/vault/session-provider";
import { useOnlineStatus } from "@/lib/pwa/use-online-status";
import { vaultSessionMessage } from "@/lib/vault/errors";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { FormMessage } from "@/components/auth/form-message";
import { PasswordInput } from "@/components/auth/password-input";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { LockNotice } from "@/components/lock/lock-notice";
import { RetryAnnouncement } from "@/components/lock/retry-announcement";
import { useRetryCountdown } from "@/components/lock/use-retry-countdown";

type LockScreenProps = {
  mismatch?: boolean;
  claimAutoPrompt: () => boolean;
  onStart?: () => Promise<void>;
  onUnlocked?: (password: string) => Promise<void>;
  onFailed?: () => void;
  onForgot: () => void;
};

export function LockScreen({ mismatch = false, claimAutoPrompt, onStart, onUnlocked, onFailed, onForgot }: LockScreenProps) {
  const { unlock, unlockRetryAt, keyringSource, lockNotice, biometricStatus, unlockWithBiometric } = useVaultSession();
  const online = useOnlineStatus();
  const [biometric, setBiometric] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const seconds = useRetryCountdown(unlockRetryAt);
  const waiting = seconds > 0;

  const tryBiometric = useCallback(async () => {
    setError(null);
    try {
      await unlockWithBiometric();
    } catch (caught) {
      if (caught instanceof BiometricError) {
        if (caught.code === "invalidated" || caught.code === "keys_changed" || caught.code === "unavailable") setBiometric(false);
        const message = biometricMessage(caught.code);
        if (message) setError(message);
      } else {
        setError(vaultSessionMessage(caught));
      }
      inputRef.current?.focus();
    }
  }, [unlockWithBiometric]);

  useEffect(() => {
    let live = true;
    const focusPassword = () => {
      if (live) inputRef.current?.focus();
    };
    const promptWhenVisible = () => {
      document.removeEventListener("visibilitychange", promptWhenVisible);
      if (!live) return;
      if (document.visibilityState === "hidden") {
        document.addEventListener("visibilitychange", promptWhenVisible);
        return;
      }
      if (claimAutoPrompt()) void tryBiometric();
      else focusPassword();
    };
    biometricStatus().then((status) => {
      if (!live) return;
      if (status !== "on") {
        focusPassword();
        return;
      }
      setBiometric(true);
      promptWhenVisible();
    }, focusPassword);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", promptWhenVisible);
    };
  }, [biometricStatus, tryBiometric, claimAutoPrompt]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || waiting) return;
    if (!password) {
      setError("Enter your master password.");
      inputRef.current?.focus();
      return;
    }
    setPending(true);
    setError(null);
    try {
      await onStart?.();
      await unlock(password);
      await onUnlocked?.(password);
    } catch (caught) {
      onFailed?.();
      setPassword("");
      setError(vaultSessionMessage(caught));
      inputRef.current?.focus();
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <section className="rounded-xl border bg-card p-5 shadow-card md:p-6" aria-labelledby="lock-title">
        <form onSubmit={handleSubmit} className="flex flex-col items-center text-center" noValidate>
          <h1 id="lock-title" className="text-xl font-semibold tracking-tight">
            Vault is locked
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {lockNotice === "password_changed" || lockNotice === "password_changed_elsewhere"
              ? "Enter your new master password to continue."
              : "Enter your master password to continue."}
          </p>
          {mismatch && (
            <p role="status" className="mt-4 w-full rounded-lg border bg-subtle px-3 py-2.5 text-left text-xs/5 text-pretty text-muted-foreground">
              The password you signed in with doesn&apos;t open your vault. Enter your master password once. It then becomes the only
              password you need.
            </p>
          )}
          {lockNotice && <LockNotice notice={lockNotice} className="mt-4 w-full" />}
          {keyringSource === "cache" && !online && (
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-md border bg-subtle px-2 py-1 text-xs text-muted-foreground">
              <CloudOff className="size-3.5" aria-hidden />
              Offline. You can still unlock.
            </p>
          )}
          <div className="mt-6 w-full space-y-3 text-left">
            {error && <FormMessage tone="error">{error}</FormMessage>}
            <Label htmlFor="unlock-password" className="sr-only">
              Master password
            </Label>
            <PasswordInput
              ref={inputRef}
              id="unlock-password"
              name="master-password"
              placeholder="Master password"
              autoComplete="off"
              required
              value={password}
              readOnly={pending}
              onChange={(event) => {
                setPassword(event.target.value);
                if (error) setError(null);
              }}
              error={error ?? undefined}
              className="font-mono"
            />
          </div>
          <Button type="submit" disabled={pending || waiting} className="mt-3 h-11 w-full md:h-9">
            {pending ? (
              <>
                <Loader2 className="motion-safe:animate-spin" aria-hidden />
                Unlocking…
              </>
            ) : waiting ? (
              <>
                <Timer aria-hidden />
                <span className="tabular-nums">Try again in {seconds}s</span>
              </>
            ) : (
              "Unlock"
            )}
          </Button>
          <RetryAnnouncement seconds={seconds} />
          {biometric && (
            <Button type="button" variant="outline" className="mt-2 h-11 w-full md:h-9" disabled={pending} onClick={() => void tryBiometric()}>
              <Fingerprint aria-hidden />
              Use biometrics
            </Button>
          )}
          <Button type="button" variant="link" className="mt-2 h-11 text-xs md:h-8" onClick={onForgot}>
            Forgot master password?
          </Button>
        </form>
      </section>
      <div className="mt-5 flex items-center justify-center gap-3 text-sm text-muted-foreground">
        <span>Finished here?</span>
        <SignOutButton />
      </div>
    </div>
  );
}
