"use client";

import { useRef, useState } from "react";
import { Check, Circle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { getLoginParams } from "@/app/(auth)/actions";
import { resolveLoginSecret } from "@/lib/auth/login-verifier";
import { createClient } from "@/lib/supabase/client";
import { isVaultSessionError, VaultSessionError, vaultSessionMessage } from "@/lib/vault/errors";
import { MASTER_PASSWORD_MAX_LENGTH } from "@/lib/vault/policy";
import type { ChangePasswordStep } from "@/lib/vault/session-core";
import { useVaultSession } from "@/lib/vault/session-provider";
import { FormField } from "@/components/common/form-field";
import { endClientSession } from "@/components/auth/end-client-session";
import { FormMessage } from "@/components/auth/form-message";
import { PasswordInput } from "@/components/auth/password-input";
import { MasterPasswordFields, newPasswordErrors, type NewPasswordErrors, type NewPasswordValues } from "@/components/lock/master-password-fields";
import { alignLoginPassword } from "@/components/lock/use-password-handoff";
import { SettingsOverlay } from "@/components/settings/settings-overlay";

const FORM_ID = "change-master-password-form";
const CURRENT_ID = "master-current";
const PREFIX = "master-next";

const STEPS: { id: ChangePasswordStep; label: string; pending: string }[] = [
  { id: "verifying", label: "Check your current master password", pending: "Checking…" },
  { id: "encrypting", label: "Secure your vault with the new password", pending: "Encrypting…" },
  { id: "saving", label: "Save the new keys to your account", pending: "Saving…" },
];

type Errors = NewPasswordErrors & { current?: string };
type DialogProps = { open: boolean; onOpenChange: (open: boolean) => void };

function changePasswordErrors(current: string, values: NewPasswordValues): Errors {
  const next: Errors = current ? {} : { current: "Enter your current master password." };
  Object.assign(next, newPasswordErrors(values));
  if (!next.password && current && values.password === current) next.password = "Choose a password that's different from your current one.";
  return next;
}

async function currentLoginSecret(password: string): Promise<string | null> {
  const params = await getLoginParams();
  if (params.mode === "error") throw new VaultSessionError("network");
  if (params.mode !== "derived") return null;
  const login = await resolveLoginSecret(params, password);
  return login.ok ? login.secret : null;
}

function firstInvalidId(errors: Errors) {
  if (errors.current) return CURRENT_ID;
  if (errors.password) return `${PREFIX}-password`;
  if (errors.confirm) return `${PREFIX}-confirm`;
  return null;
}

function ChangeProgress({ step }: { step: ChangePasswordStep }) {
  const active = STEPS.findIndex((item) => item.id === step);
  return (
    <ol aria-label="Progress" className="space-y-2 rounded-lg border bg-subtle px-3 py-3">
      {STEPS.map((item, index) => {
        const done = index < active;
        const current = index === active;
        return (
          <li
            key={item.id}
            aria-current={current ? "step" : undefined}
            className={cn("flex items-center gap-2.5 text-sm", done || current ? "text-foreground" : "text-muted-foreground")}
          >
            {done ? (
              <Check className="size-4 shrink-0 text-success" aria-hidden />
            ) : current ? (
              <Loader2 className="size-4 shrink-0 motion-safe:animate-spin" aria-hidden />
            ) : (
              <Circle className="size-4 shrink-0" aria-hidden />
            )}
            <span>{item.label}</span>
            <span className="sr-only">{done ? "(done)" : current ? "(in progress)" : "(waiting)"}</span>
          </li>
        );
      })}
    </ol>
  );
}

function ChangeMasterPasswordOverlay({ onOpenChange }: Omit<DialogProps, "open">) {
  const { changeMasterPassword, userId, lockAndWipe } = useVaultSession();
  const formRef = useRef<HTMLFormElement>(null);
  const [current, setCurrent] = useState("");
  const [values, setValues] = useState<NewPasswordValues>({ password: "", confirm: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [step, setStep] = useState<ChangePasswordStep | null>(null);
  const pending = step !== null;

  function focusField(id: string | null) {
    if (id) formRef.current?.querySelector<HTMLInputElement>(`#${id}`)?.focus();
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const next = changePasswordErrors(current, values);
    setErrors(next);
    setMessage(null);
    if (Object.values(next).some(Boolean)) {
      focusField(firstInvalidId(next));
      return;
    }

    setStep("verifying");
    try {
      const secret = await currentLoginSecret(current);
      await changeMasterPassword(current, values.password, { onProgress: setStep });
      toast.success("Master password changed", {
        description: "Vault is locked. Unlock with your new master password.",
      });
      onOpenChange(false);
      if (!secret) return;
      const outcome = await alignLoginPassword(values.password, secret);
      if (outcome === "signed-out") {
        await endClientSession({
          reason: "password-changed",
          userId,
          supabase: createClient(),
          lock: () => void lockAndWipe().catch(() => undefined),
        });
      } else if (outcome === "failed") {
        toast.error("Sign-in still uses your old password", {
          description: "The next time you sign in, use the old password, then unlock with the new one.",
          duration: 15_000,
        });
      }
    } catch (error) {
      const text = vaultSessionMessage(error);
      setStep(null);
      if (isVaultSessionError(error) && error.code === "wrong_password") {
        setErrors({ current: text });
        setCurrent("");
        requestAnimationFrame(() => focusField(CURRENT_ID));
      } else if (isVaultSessionError(error) && (error.code === "weak_password" || error.code === "same_password")) {
        setErrors({ password: text });
        requestAnimationFrame(() => focusField(`${PREFIX}-password`));
      } else {
        setMessage(
          isVaultSessionError(error) && (error.code === "network" || error.code === "server" || error.code === "offline")
            ? `${text} Your master password hasn't changed.`
            : text,
        );
      }
    }
  }

  const activeStep = STEPS.find((item) => item.id === step);

  return (
    <SettingsOverlay
      open
      onOpenChange={onOpenChange}
      title="Change master password"
      description="Changes the one password that signs you in and unlocks your vault. Your items stay encrypted with the same key."
      action={{ formId: FORM_ID, label: "Change password", pendingLabel: activeStep?.pending ?? "Changing…", pending }}
    >
      <form ref={formRef} id={FORM_ID} onSubmit={handleSubmit} className="space-y-4" noValidate>
        {message && <FormMessage tone="error">{message}</FormMessage>}
        <FormField id={CURRENT_ID} label="Current master password" error={errors.current} required>
          <PasswordInput
            id={CURRENT_ID}
            name="current-master-password"
            autoComplete="off"
            required
            aria-required
            maxLength={MASTER_PASSWORD_MAX_LENGTH}
            disabled={pending}
            value={current}
            onChange={(event) => {
              setCurrent(event.target.value);
              if (errors.current) setErrors((prev) => ({ ...prev, current: undefined }));
            }}
            error={errors.current}
            className="font-mono"
          />
        </FormField>
        <MasterPasswordFields
          idPrefix={PREFIX}
          label="New master password"
          values={values}
          errors={errors}
          disabled={pending}
          onChange={(field, value) => {
            setValues((prev) => ({ ...prev, [field]: value }));
            if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
          }}
        />
        <div aria-live="polite">
          {step ? (
            <ChangeProgress step={step} />
          ) : (
            <p className="rounded-lg border bg-subtle px-3 py-2.5 text-xs/5 text-muted-foreground">
              Vault then locks this device and signs out every other one. Use the new password from then on. Your recovery key
              keeps working. If biometric unlock is on, confirm it once more when asked, or it turns off. Vault can&apos;t recover a forgotten master password.
            </p>
          )}
        </div>
      </form>
    </SettingsOverlay>
  );
}

export function ChangeMasterPasswordDialog({ open, onOpenChange }: DialogProps) {
  return open ? <ChangeMasterPasswordOverlay onOpenChange={onOpenChange} /> : null;
}
