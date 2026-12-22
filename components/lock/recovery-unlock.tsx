"use client";

import { useState } from "react";
import { ArrowLeft, Timer } from "lucide-react";
import { cn } from "@/lib/utils";
import { useVaultSession } from "@/lib/vault/session-provider";
import { isVaultSessionError, vaultSessionMessage } from "@/lib/vault/errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField, inputClass } from "@/components/common/form-field";
import { AuthCard } from "@/components/auth/auth-card";
import { FormMessage } from "@/components/auth/form-message";
import { SubmitButton } from "@/components/auth/submit-button";
import {
  MasterPasswordFields,
  newPasswordErrors,
  type NewPasswordErrors,
  type NewPasswordValues,
} from "@/components/lock/master-password-fields";
import { RetryAnnouncement } from "@/components/lock/retry-announcement";
import { useRetryCountdown } from "@/components/lock/use-retry-countdown";

type RecoveryUnlockProps = {
  onBack: () => void;
  onStart: () => void;
  onRecovered: (recoveryKey: string, password: string) => void;
  onFailed: () => void;
};

type Errors = NewPasswordErrors & { recoveryKey?: string };

export function RecoveryUnlock({ onBack, onStart, onRecovered, onFailed }: RecoveryUnlockProps) {
  const { unlockWithRecovery, unlockRetryAt, hasRecoveryKey } = useVaultSession();
  const [recoveryKey, setRecoveryKey] = useState("");
  const [values, setValues] = useState<NewPasswordValues>({ password: "", confirm: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const seconds = useRetryCountdown(unlockRetryAt);
  const waiting = seconds > 0;

  function update(field: keyof NewPasswordValues, value: string) {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || waiting) return;
    const next: Errors = recoveryKey.trim() ? newPasswordErrors(values) : { recoveryKey: "Enter your recovery key." };
    setErrors(next);
    setMessage(null);
    if (Object.keys(next).length > 0) return;
    setPending(true);
    onStart();
    try {
      const result = await unlockWithRecovery(recoveryKey, values.password);
      setRecoveryKey("");
      setValues({ password: "", confirm: "" });
      onRecovered(result.recoveryKey, values.password);
    } catch (error) {
      onFailed();
      if (isVaultSessionError(error) && (error.code === "invalid_recovery_key" || error.code === "wrong_recovery_key")) {
        setErrors({ recoveryKey: error.message });
      } else {
        setMessage(vaultSessionMessage(error));
      }
    } finally {
      setPending(false);
    }
  }

  const back = (
    <Button type="button" variant="ghost" className="h-11 gap-1.5 md:h-8" onClick={onBack}>
      <ArrowLeft aria-hidden />
      Back to unlock
    </Button>
  );

  if (!hasRecoveryKey) {
    return (
      <AuthCard
        title="No recovery key"
        description="This vault doesn't have a recovery key, so it can only be opened with your master password."
        footer={back}
      >
        <p className="rounded-lg border bg-subtle px-3 py-2.5 text-xs/5 text-muted-foreground">
          Vault never sees your master password, so we can&apos;t reset it for you.
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Reset master password"
      description="Enter your recovery key, then choose a new master password. Everything in your vault stays as it is."
      footer={back}
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {message && <FormMessage tone="error">{message}</FormMessage>}
        <FormField id="recovery-key" label="Recovery key" error={errors.recoveryKey}>
          <Input
            id="recovery-key"
            name="recovery-key"
            value={recoveryKey}
            onChange={(event) => {
              setRecoveryKey(event.target.value);
              if (errors.recoveryKey) setErrors((prev) => ({ ...prev, recoveryKey: undefined }));
            }}
            disabled={pending}
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            placeholder="XXXX-XXXX-XXXX-…"
            aria-invalid={Boolean(errors.recoveryKey) || undefined}
            aria-describedby={errors.recoveryKey ? "recovery-key-error" : undefined}
            className={cn(inputClass, "font-mono uppercase tabular-nums")}
          />
        </FormField>
        <MasterPasswordFields
          idPrefix="recovery-master"
          label="New master password"
          values={values}
          errors={errors}
          disabled={pending}
          onChange={update}
        />
        {waiting ? (
          <Button type="submit" disabled className="h-11 w-full md:h-9">
            <Timer aria-hidden />
            <span className="tabular-nums">Try again in {seconds}s</span>
          </Button>
        ) : (
          <SubmitButton pending={pending} pendingLabel="Resetting…">
            Reset and unlock
          </SubmitButton>
        )}
        <RetryAnnouncement seconds={seconds} />
      </form>
    </AuthCard>
  );
}
