"use client";

import { logError } from "@/lib/diagnostics/error-log";
import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { BACKUP_MIME_TYPE, isBackupError, type BackupEntryFailure, type BackupProgress as Progress } from "@/lib/backup";
import { attachmentCacheFromSyncEngine } from "@/lib/files/cache";
import { nowIso, plural } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { useVault } from "@/lib/vault-store";
import type { SyncEngine } from "@/lib/sync/engine";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/common/form-field";
import { FormMessage } from "@/components/auth/form-message";
import { PasswordInput } from "@/components/auth/password-input";
import { BackupFailures } from "@/components/settings/backup-failures";
import { BackupProgress } from "@/components/settings/backup-progress";
import { BackupServiceError, downloadTextFile, exportBackup } from "@/components/settings/backup-service";
import { SettingsOverlay } from "@/components/settings/settings-overlay";
import { formatBytes } from "@/components/settings/settings-format";

const FORM_ID = "backup-export-form";

type Phase =
  | { step: "form"; error?: string; fieldError?: string }
  | { step: "working"; progress: Progress | null }
  | { step: "done"; filename: string; items: number; files: number; bytes: number; failures: BackupEntryFailure[]; text: string };

type BackupExportDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  engine: SyncEngine | null;
};

function BackupExportOverlay({ onOpenChange, userId, engine }: Omit<BackupExportDialogProps, "open">) {
  const { actions } = useVault();
  const [password, setPassword] = useState("");
  const [phase, setPhase] = useState<Phase>({ step: "form" });

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!password) return setPhase({ step: "form", fieldError: "Enter your master password." });
    setPhase({ step: "working", progress: null });
    try {
      const result = await exportBackup({
        supabase: createClient(),
        userId,
        password,
        cache: engine ? attachmentCacheFromSyncEngine(engine) : null,
        beforeExport: engine ? () => engine.syncNow() : undefined,
        onProgress: (progress) => setPhase({ step: "working", progress }),
      });
      setPassword("");
      const saved = await downloadTextFile(result.text, result.filename, BACKUP_MIME_TYPE);
      if (!saved) return setPhase({ step: "form", error: "The backup wasn't saved to this device. Try again." });
      actions.setPreference("lastBackupAt", nowIso());
      setPhase({
        step: "done",
        filename: result.filename,
        items: result.summary.itemCount,
        files: result.summary.attachmentCount,
        bytes: result.summary.attachmentBytes,
        failures: result.failures,
        text: result.text,
      });
      if (result.failures.length === 0) toast.success("Backup downloaded", { description: result.filename });
      else toast.warning("Backup downloaded with gaps", { description: `${plural(result.failures.length, "entry", "entries")} couldn't be included.` });
    } catch (error) {
      if (error instanceof BackupServiceError && error.code === "wrong_password") {
        setPhase({ step: "form", fieldError: error.message });
      } else {
        logError("backup", error);
        const message = error instanceof BackupServiceError || isBackupError(error) ? error.message : "The backup couldn't be created. Try again.";
        setPhase({ step: "form", error: message });
      }
    }
  }

  const working = phase.step === "working";

  return (
    <SettingsOverlay
      open
      onOpenChange={onOpenChange}
      title="Export encrypted backup"
      description="Downloads a .vaultbackup file. It stays encrypted and opens only with this master password."
      action={phase.step === "done" ? undefined : { formId: FORM_ID, label: "Create backup", pendingLabel: "Creating…", pending: working }}
    >
      {phase.step === "done" ? (
        <div className="space-y-4">
          <FormMessage tone="success">
            {phase.filename} saved with {plural(phase.items, "item")} and {plural(phase.files, "file")} ({formatBytes(phase.bytes)}).
          </FormMessage>
          <BackupFailures title="Some entries weren't included" failures={phase.failures} />
          <p className="text-xs/5 text-muted-foreground">
            Keep the file somewhere other than this device. To restore it you&apos;ll need the master password you used today, even if you
            change it later.
          </p>
          <Button
            variant="outline"
            className="h-11 w-full gap-1.5 md:h-9"
            onClick={() => void downloadTextFile(phase.text, phase.filename, BACKUP_MIME_TYPE)}
          >
            <Download aria-hidden />
            Download again
          </Button>
        </div>
      ) : (
        <form id={FORM_ID} onSubmit={handleSubmit} className="space-y-4" noValidate>
          {phase.step === "form" && phase.error && <FormMessage tone="error">{phase.error}</FormMessage>}
          <FormField id="backup-export-password" label="Master password" error={phase.step === "form" ? phase.fieldError : undefined}>
            <PasswordInput
              id="backup-export-password"
              name="master-password"
              autoComplete="off"
              required
              disabled={working}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (phase.step === "form" && phase.fieldError) setPhase({ step: "form" });
              }}
              error={phase.step === "form" ? phase.fieldError : undefined}
              className="font-mono"
            />
          </FormField>
          {working && <BackupProgress kind="export" progress={phase.progress} />}
          <p className="rounded-lg border bg-subtle px-3 py-2.5 text-xs/5 text-muted-foreground">
            Pending changes on this device are synced first. Files are downloaded and checked before they&apos;re added, so large vaults
            can take a few minutes. Item contents are encrypted; counts and dates are not.
          </p>
        </form>
      )}
    </SettingsOverlay>
  );
}

export function BackupExportDialog({ open, ...props }: BackupExportDialogProps) {
  return open ? <BackupExportOverlay {...props} /> : null;
}
