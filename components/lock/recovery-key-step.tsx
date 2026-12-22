"use client";

import { useState } from "react";
import { Check, Copy, Download, Printer } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useCopy } from "@/lib/use-copy";
import { useBackHandler } from "@/lib/native/back-navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField, inputClass } from "@/components/common/form-field";
import { FormMessage } from "@/components/auth/form-message";
import { saveObjectUrl } from "@/components/files/save-file";
import { AuthCard } from "@/components/auth/auth-card";
import { RecoveryKeyPrintSheet } from "@/components/lock/recovery-key-print-sheet";

type RecoveryKeyStepProps = {
  recoveryKey: string;
  reason: "setup" | "recovery" | "regenerated";
  oldLogin?: string;
  onDone: () => void;
};

const COPY = {
  setup: {
    title: "Save your recovery key",
    description: "If you forget your master password, this key is the only way back into your vault. It's shown once.",
  },
  recovery: {
    title: "Save your new recovery key",
    description: "Your master password is reset and your old recovery key no longer works. This new key is shown once.",
  },
  regenerated: {
    title: "Save your new recovery key",
    description: "Your old recovery key no longer works. This new key is shown once.",
  },
} as const;

function normalizeGroup(value: string) {
  return value.toUpperCase().replace(/[\s_-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
}

function pickGroup(count: number) {
  const value = new Uint32Array(1);
  crypto.getRandomValues(value);
  return value[0] % count;
}

async function downloadRecoveryKey(recoveryKey: string) {
  const text = [
    "Vault recovery key",
    `Saved ${new Date().toISOString().slice(0, 10)}`,
    "",
    recoveryKey,
    "",
    "Keep this somewhere safe and offline. Anyone with this key and access to your account",
    "can reset your master password. Vault can't recover it for you.",
    "",
  ].join("\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  try {
    if (await saveObjectUrl(url, "vault-recovery-key.txt")) toast.success("Recovery key downloaded");
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

export function RecoveryKeyStep({ recoveryKey, reason, oldLogin, onDone }: RecoveryKeyStepProps) {
  const groups = recoveryKey.split("-");
  const [phase, setPhase] = useState<"show" | "confirm">("show");
  const [groupIndex] = useState(() => pickGroup(groups.length));
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { copied, copy } = useCopy();
  const text = COPY[reason];
  const groupNumber = groupIndex + 1;

  useBackHandler(phase === "confirm", () => {
    setPhase("show");
    setError(null);
    return "handled";
  });

  function handleConfirm(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (normalizeGroup(answer) !== groups[groupIndex]) {
      setError(`That doesn't match group ${groupNumber}. Check your saved key.`);
      return;
    }
    onDone();
  }

  if (phase === "confirm") {
    return (
      <AuthCard
        title="Confirm you saved it"
        description={`Enter group ${groupNumber} of ${groups.length} from your recovery key.`}
      >
        <form onSubmit={handleConfirm} className="space-y-4" noValidate>
          <FormField id="recovery-confirm" label={`Group ${groupNumber}`} error={error ?? undefined}>
            <Input
              id="recovery-confirm"
              value={answer}
              onChange={(event) => {
                setAnswer(event.target.value);
                if (error) setError(null);
              }}
              maxLength={6}
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
              placeholder="XXXX"
              aria-invalid={Boolean(error) || undefined}
              aria-describedby={error ? "recovery-confirm-error" : undefined}
              className={cn(inputClass, "font-mono tracking-widest uppercase tabular-nums")}
            />
          </FormField>
          <div className="flex flex-col gap-2">
            <Button type="submit" disabled={!answer.trim()} className="h-11 w-full md:h-9">
              Finish
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="h-11 w-full md:h-9"
              onClick={() => {
                setPhase("show");
                setAnswer("");
                setError(null);
              }}
            >
              Show key again
            </Button>
          </div>
        </form>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={text.title} description={text.description}>
      <RecoveryKeyPrintSheet groups={groups} />
      <div className="space-y-4">
        {oldLogin && (
          <FormMessage tone="info">
            <span className="block font-medium">Sign-in still uses your old password</span>
            <span className="mt-0.5 block">{oldLogin}</span>
          </FormMessage>
        )}
        <div role="group" aria-label="Recovery key" className="rounded-lg border bg-subtle p-3 md:p-4">
          <p className="sr-only">{recoveryKey}</p>
          <ol aria-hidden className="grid grid-cols-4 gap-x-2 gap-y-2.5 font-mono text-sm tracking-wide tabular-nums select-all">
            {groups.map((group, index) => (
              <li key={index} className="flex flex-col items-center">
                <span className="text-xs tracking-normal text-muted-foreground select-none">{index + 1}</span>
                {group}
              </li>
            ))}
          </ol>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-11 md:h-9"
            onClick={() => void copy(recoveryKey, "Recovery key")}
          >
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copied ? "Copied" : "Copy"}
          </Button>
          <Button type="button" variant="outline" className="h-11 md:h-9" onClick={() => downloadRecoveryKey(recoveryKey)}>
            <Download aria-hidden />
            Download
          </Button>
          <Button type="button" variant="outline" className="h-11 md:h-9" onClick={() => window.print()}>
            <Printer aria-hidden />
            Print
          </Button>
        </div>
        <p className="text-sm font-medium">Keep it offline, away from this device.</p>
        <p className="rounded-lg border bg-subtle px-3 py-2.5 text-xs/5 text-muted-foreground">
          If you copy it, paste it somewhere safe within 30 seconds. After that it&apos;s cleared from the clipboard. Print it, or store it in a password manager you trust. Anyone with this key and access to your account can reset
          your master password.
        </p>
        <Button type="button" className="h-11 w-full md:h-9" onClick={() => setPhase("confirm")}>
          I&apos;ve saved it
        </Button>
      </div>
    </AuthCard>
  );
}
