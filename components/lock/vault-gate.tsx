"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useBackHandler } from "@/lib/native/back-navigation";
import { useVaultSession, VaultSessionProvider } from "@/lib/vault/session-provider";
import { LockScreen } from "@/components/lock/lock-screen";
import { LockShell } from "@/components/lock/lock-shell";
import { RecoveryKeyHoldContext } from "@/components/lock/recovery-key-hold";
import { RecoveryKeyStep } from "@/components/lock/recovery-key-step";
import { RecoveryUnlock } from "@/components/lock/recovery-unlock";
import { SetupMasterPassword } from "@/components/lock/setup-master-password";
import { loginAfterReset, OLD_LOGIN_HELP, usePasswordHandoff, type LoginAfterReset } from "@/components/lock/use-password-handoff";
import { VaultLoading } from "@/components/lock/vault-loading";
import { VaultUnavailable } from "@/components/lock/vault-unavailable";
import { SessionWatchdog } from "@/components/auth/session-watchdog";

type PendingRecoveryKey = { key: string | null; reason: "setup" | "recovery" | "regenerated"; password?: string; login?: LoginAfterReset };

type VaultGateProps = {
  userId?: string;
  children: React.ReactNode;
};

export function VaultGate({ userId, children }: VaultGateProps) {
  return (
    <VaultSessionProvider userId={userId}>
      <VaultGateContent>{children}</VaultGateContent>
    </VaultSessionProvider>
  );
}

function VaultGateContent({ children }: { children: React.ReactNode }) {
  const session = useVaultSession();
  const { onLock, userId: lockedUserId } = session;
  const [pending, setPending] = useState<PendingRecoveryKey | null>(null);
  const [mode, setMode] = useState<"password" | "recovery">("password");

  const { waiting, ready, holding, mismatch, begin, cancel, complete, attempt } = usePasswordHandoff();

  const promptedFor = useRef<string | null>(null);
  const claimAutoPrompt = useCallback(() => {
    if (!lockedUserId || promptedFor.current === lockedUserId) return false;
    promptedFor.current = lockedUserId;
    return true;
  }, [lockedUserId]);

  const heldKey = useRef<string | null>(null);
  const holdKey = useCallback((recoveryKey: string | null) => {
    heldKey.current = recoveryKey;
  }, []);

  useEffect(
    () =>
      onLock((reason) => {
        promptedFor.current = null;
        const held = heldKey.current;
        heldKey.current = null;
        const keep = reason !== "signed_out";
        setPending((current) => {
          if (!keep) return null;
          if (held) return { key: held, reason: "regenerated" };
          if (!current?.key) return null;
          const login = current.reason === "recovery" && current.login !== "current" ? "old" : current.login;
          return { key: current.key, reason: current.reason, login };
        });
        setMode("password");
      }),
    [onLock],
  );

  useEffect(() => {
    if (!ready || (session.status !== "locked" && session.status !== "needs-setup")) return;
    claimAutoPrompt();
    void attempt({
      onStart: () => setPending({ key: null, reason: "setup" }),
      onCreated: (key, password) => setPending({ key, reason: "setup", password }),
      onFailed: () => setPending(null),
    });
  }, [ready, session.status, attempt, claimAutoPrompt]);

  function finishRecoveryKey() {
    if (pending?.password) void complete(pending.password, pending.login === "checking" || pending.login === "pending");
    setPending(null);
  }

  function trackLogin(password: string) {
    void loginAfterReset(password).then((login) =>
      setPending((current) => (current?.key && current.password === password ? { ...current, login } : current)),
    );
  }

  async function finishUnlock(password: string) {
    if (pending?.key && pending.reason === "recovery" && pending.login === "old") {
      setPending({ ...pending, password, login: "checking" });
      trackLogin(password);
      cancel();
      return;
    }
    await complete(password);
  }

  const gated = session.status !== "unlocked" || pending !== null || holding;

  useBackHandler(gated, () => {
    if (session.status !== "locked" || waiting || mode !== "recovery") return "exit";
    setMode("password");
    return "handled";
  });

  if (session.status === "unlocked" && !pending && !holding) {
    return <RecoveryKeyHoldContext value={holdKey}>{children}</RecoveryKeyHoldContext>;
  }

  let screen: React.ReactNode;
  const expect = (reason: PendingRecoveryKey["reason"]) => ({
    onStart: () => setPending({ key: null, reason }),
    onFailed: () => setPending(null),
  });

  if (session.status === "unlocked" && pending) {
    screen =
      pending.key === null ? (
        <VaultLoading />
      ) : (
        <RecoveryKeyStep recoveryKey={pending.key} reason={pending.reason} oldLogin={pending.login === "old" ? OLD_LOGIN_HELP : undefined} onDone={finishRecoveryKey} />
      );
  } else if (session.status === "unlocked" || (waiting && session.status !== "loading")) {
    screen = <VaultLoading />;
  } else if (session.status === "needs-setup") {
    screen = <SetupMasterPassword {...expect("setup")} onCreated={(key, password) => setPending({ key, reason: "setup", password })} />;
  } else if (session.status === "locked") {
    screen =
      mode === "recovery" ? (
        <RecoveryUnlock
          {...expect("recovery")}
          onBack={() => setMode("password")}
          onRecovered={(key, password) => {
            setPending({ key, reason: "recovery", password, login: "checking" });
            trackLogin(password);
            setMode("password");
          }}
        />
      ) : (
        <LockScreen
          mismatch={mismatch}
          claimAutoPrompt={claimAutoPrompt}
          onStart={begin}
          onUnlocked={finishUnlock}
          onFailed={cancel}
          onForgot={() => setMode("recovery")}
        />
      );
  } else if (session.loadError) {
    screen = <VaultUnavailable error={session.loadError} onRetry={session.retry} />;
  } else {
    screen = <VaultLoading />;
  }

  return (
    <LockShell>
      {session.userId && <SessionWatchdog />}
      {screen}
    </LockShell>
  );
}
