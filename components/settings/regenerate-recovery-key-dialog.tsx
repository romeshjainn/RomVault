"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { isVaultSessionError, vaultSessionMessage } from "@/lib/vault/errors";
import { MASTER_PASSWORD_MAX_LENGTH } from "@/lib/vault/policy";
import { useVaultSession } from "@/lib/vault/session-provider";
import { FormField } from "@/components/common/form-field";
import { FormMessage } from "@/components/auth/form-message";
import { PasswordInput } from "@/components/auth/password-input";
import { useHoldRecoveryKey } from "@/components/lock/recovery-key-hold";
import { RecoveryKeyStep } from "@/components/lock/recovery-key-step";
import { SettingsOverlay } from "@/components/settings/settings-overlay";

const FORM_ID = "regenerate-recovery-key-form";

type DialogProps = { open: boolean; onOpenChange: (open: boolean) => void };

function RegenerateRecoveryKeyOverlay({ onOpenChange }: Omit<DialogProps, "open">) {
  const { regenerateRecoveryKey, hasRecoveryKey } = useVaultSession();
  const holdRecoveryKey = useHoldRecoveryKey();
  const [password, setPassword] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    if (!password) {
      setFieldError("Enter your master password.");
      inputRef.current?.focus();
      return;
    }
    setPending(true);
    try {
      const result = await regenerateRecoveryKey(password);
      setPassword("");
      holdRecoveryKey(result.recoveryKey);
      setRecoveryKey(result.recoveryKey);
    } catch (error) {
      const text = vaultSessionMessage(error);
      if (isVaultSessionError(error) && error.code === "wrong_password") {
        setFieldError(text);
        setPassword("");
        requestAnimationFrame(() => inputRef.current?.focus());
      } else {
        setMessage(hasRecoveryKey ? `${text} Your current recovery key still works.` : text);
      }
    } finally {
      setPending(false);
    }
  }

  if (recoveryKey) {
    return (
      <SettingsOverlay open onOpenChange={onOpenChange} title="New recovery key" description="Save it before you close this window." locked>
        <RecoveryKeyStep
          recoveryKey={recoveryKey}
          reason="regenerated"
          onDone={() => {
            holdRecoveryKey(null);
            setRecoveryKey(null);
            toast.success("Recovery key saved", { description: "Your previous recovery key no longer works." });
            onOpenChange(false);
          }}
        />
      </SettingsOverlay>
    );
  }

  return (
    <SettingsOverlay
      open
      onOpenChange={onOpenChange}
      title={hasRecoveryKey ? "Create a new recovery key" : "Create a recovery key"}
      description={
        hasRecoveryKey
          ? "Your current recovery key stops working as soon as the new one is created."
          : "A recovery key lets you reset your master password if you forget it."
      }
      action={{ formId: FORM_ID, label: "Create key", pendingLabel: "Creating…", pending }}
    >
      <form id={FORM_ID} onSubmit={handleSubmit} className="space-y-4" noValidate>
        {message && <FormMessage tone="error">{message}</FormMessage>}
        <FormField id="recovery-master-password" label="Master password" error={fieldError ?? undefined} required>
          <PasswordInput
            ref={inputRef}
            id="recovery-master-password"
            name="master-password"
            autoComplete="off"
            required
            aria-required
            maxLength={MASTER_PASSWORD_MAX_LENGTH}
            disabled={pending}
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              if (fieldError) setFieldError(null);
            }}
            error={fieldError ?? undefined}
            className="font-mono"
          />
        </FormField>
        <p className="rounded-lg border bg-subtle px-3 py-2.5 text-xs/5 text-muted-foreground">
          The new key is shown once. You&apos;ll copy or download it, then confirm part of it before closing. Your other
          devices lock and ask for your master password again. If biometric unlock is on, confirm it once more when asked, or it turns off.
        </p>
      </form>
    </SettingsOverlay>
  );
}

export function RegenerateRecoveryKeyDialog({ open, onOpenChange }: DialogProps) {
  return open ? <RegenerateRecoveryKeyOverlay onOpenChange={onOpenChange} /> : null;
}
