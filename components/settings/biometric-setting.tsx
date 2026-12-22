"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { BiometricError, biometricMessage } from "@/lib/vault/biometric-store";
import { isVaultSessionError, vaultSessionMessage } from "@/lib/vault/errors";
import { MASTER_PASSWORD_MAX_LENGTH } from "@/lib/vault/policy";
import { useVaultSession } from "@/lib/vault/session-provider";
import { FormField } from "@/components/common/form-field";
import { FormMessage } from "@/components/auth/form-message";
import { PasswordInput } from "@/components/auth/password-input";
import { SettingRow } from "@/components/settings/setting-row";
import { SettingsOverlay } from "@/components/settings/settings-overlay";
import { Switch } from "@/components/ui/switch";

const FORM_ID = "enable-biometric-form";

function EnableOverlay({ onOpenChange, onEnabled }: { onOpenChange: (open: boolean) => void; onEnabled: () => void }) {
  const { enableBiometric } = useVaultSession();
  const [password, setPassword] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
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
      await enableBiometric(password);
      setPassword("");
      toast.success("Biometric unlock is on");
      onEnabled();
      onOpenChange(false);
    } catch (error) {
      if (isVaultSessionError(error) && error.code === "wrong_password") {
        setFieldError(error.message);
        setPassword("");
        requestAnimationFrame(() => inputRef.current?.focus());
      } else if (error instanceof BiometricError) {
        if (error.code !== "cancelled") setMessage(biometricMessage(error.code));
      } else {
        setMessage(vaultSessionMessage(error));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <SettingsOverlay
      open
      onOpenChange={onOpenChange}
      title="Turn on biometric unlock"
      description="Your vault key is sealed by this device's secure hardware and opens only with your fingerprint, face or screen lock."
      action={{ formId: FORM_ID, label: "Continue", pendingLabel: "Waiting…", pending }}
    >
      <form id={FORM_ID} onSubmit={handleSubmit} className="space-y-4" noValidate>
        {message && <FormMessage tone="error">{message}</FormMessage>}
        <FormField id="biometric-master-password" label="Master password" error={fieldError ?? undefined} required>
          <PasswordInput
            ref={inputRef}
            id="biometric-master-password"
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
          Your master password still works, and is needed again if you add a fingerprint or sign out. After you change your password or recovery key here, confirm biometrics once more to keep it on.
        </p>
      </form>
    </SettingsOverlay>
  );
}

function reason(state: "checking" | "unsupported" | "unavailable" | "off" | "on", unlocked: boolean): string {
  if (state === "checking") return "Checking this device…";
  if (state === "unsupported") {
    return "Not available here. It needs the Vault Android app, or a browser with passkey support over HTTPS.";
  }
  if (state === "unavailable") return "No fingerprint, face or screen lock is set up on this device. Add one in your device settings.";
  if (!unlocked) return "Unlock Vault to change this.";
  return "Open Vault with your fingerprint, face or screen lock. Your master password stays as backup.";
}

export function BiometricSetting() {
  const { status, biometricStatus, disableBiometric } = useVaultSession();
  const [state, setState] = useState<"checking" | "unsupported" | "unavailable" | "off" | "on">("checking");
  const [open, setOpen] = useState(false);
  const unlocked = status === "unlocked";

  useEffect(() => {
    let live = true;
    void biometricStatus().then((next) => live && setState(next));
    return () => {
      live = false;
    };
  }, [biometricStatus, unlocked]);

  return (
    <>
      <SettingRow
        label="Unlock with biometrics"
        description={reason(state, unlocked)}
      >
        <Switch
          aria-label="Unlock with biometrics"
          checked={state === "on"}
          disabled={!unlocked || state === "checking" || state === "unsupported" || state === "unavailable"}
          onCheckedChange={(next) => {
            if (next) setOpen(true);
            else void disableBiometric().then(() => setState("off"));
          }}
        />
      </SettingRow>
      {open && <EnableOverlay onOpenChange={setOpen} onEnabled={() => setState("on")} />}
    </>
  );
}
