"use client";

import { logError } from "@/lib/diagnostics/error-log";
import { useState } from "react";
import { FileUp } from "lucide-react";
import { toast } from "sonner";
import {
  BACKUP_EXTENSION,
  isBackupError,
  readBackupSummary,
  type BackupProgress as Progress,
  type BackupSummary,
  type RestoreMode,
  type RestoreReport,
} from "@/lib/backup";
import { formatDateTime, plural } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import type { SyncEngine } from "@/lib/sync/engine";
import { vaultSessionMessage } from "@/lib/vault/errors";
import { cn } from "@/lib/utils";
import { ConfirmDeleteDialog } from "@/components/common/confirm-delete-dialog";
import { FormField } from "@/components/common/form-field";
import { FormMessage } from "@/components/auth/form-message";
import { PasswordInput } from "@/components/auth/password-input";
import { BackupFailures } from "@/components/settings/backup-failures";
import { BackupProgress } from "@/components/settings/backup-progress";
import { BackupServiceError, restoreFromBackup } from "@/components/settings/backup-service";
import { SegmentedControl } from "@/components/common/segmented-control";
import { SettingsOverlay } from "@/components/settings/settings-overlay";
import { formatBytes } from "@/components/settings/settings-format";

const FORM_ID = "backup-restore-form";
const MAX_BACKUP_FILE_BYTES = 512 * 1024 ** 2;
const LARGE_BACKUP_FILE_BYTES = 128 * 1024 ** 2;

const MODES: { value: RestoreMode; label: string }[] = [
  { value: "skip-existing", label: "Keep current" },
  { value: "overwrite", label: "Use backup" },
];

type Selected = { name: string; size: number; text: string; summary: BackupSummary };

type Phase =
  | { step: "form"; error?: string; passwordError?: string; fileError?: string }
  | { step: "working"; progress: Progress | null }
  | { step: "done"; report: RestoreReport };

type BackupRestoreDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  getVaultKey: () => CryptoKey;
  engine: SyncEngine | null;
};

function RestoreReportView({ report }: { report: RestoreReport }) {
  const { items, attachments } = report;
  return (
    <div className="space-y-4">
      <FormMessage tone={report.complete ? "success" : "error"}>
        {report.complete ? "Restore finished." : "Restore finished, but some entries couldn't be restored."}
      </FormMessage>
      <dl className="grid grid-cols-3 gap-2 text-center">
        {[
          { label: "Restored", value: items.restored + attachments.restored },
          { label: "Skipped", value: items.skipped + attachments.skipped },
          { label: "Failed", value: items.failed + attachments.failed },
        ].map((stat) => (
          <div key={stat.label} className="rounded-lg border bg-subtle px-2 py-2.5">
            <dt className="text-xs text-muted-foreground">{stat.label}</dt>
            <dd className="mt-0.5 font-mono text-lg font-semibold tabular-nums">{stat.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs/5 text-muted-foreground">
        {plural(items.restored, "item")} and {plural(attachments.restored, "file")} restored. Skipped entries already exist in your vault.
      </p>
      <BackupFailures title="Not restored" failures={report.failures} />
    </div>
  );
}

function BackupRestoreOverlay({ onOpenChange, userId, getVaultKey, engine }: Omit<BackupRestoreDialogProps, "open">) {
  const [selected, setSelected] = useState<Selected | null>(null);
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<RestoreMode>("skip-existing");
  const [phase, setPhase] = useState<Phase>({ step: "form" });
  const [confirming, setConfirming] = useState(false);
  const [largeFile, setLargeFile] = useState<File | null>(null);
  const working = phase.step === "working";

  async function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size === 0 || file.size > MAX_BACKUP_FILE_BYTES) {
      setSelected(null);
      const fileError =
        file.size === 0 ? "This file is empty." : `This file is ${formatBytes(file.size)}. Vault can open backups up to ${formatBytes(MAX_BACKUP_FILE_BYTES)}.`;
      return setPhase({ step: "form", fileError });
    }
    if (file.size > LARGE_BACKUP_FILE_BYTES) return setLargeFile(file);
    await openFile(file);
  }

  async function openFile(file: File) {
    try {
      const text = await file.text();
      setSelected({ name: file.name, size: file.size, text, summary: readBackupSummary(text) });
      setPhase({ step: "form" });
    } catch (error) {
      setSelected(null);
      setPhase({ step: "form", fileError: isBackupError(error) ? error.message : "This file couldn't be read." });
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return setPhase({ step: "form", fileError: "Choose a backup file." });
    if (!password) return setPhase({ step: "form", passwordError: "Enter the master password used for this backup." });
    if (mode === "overwrite") return setConfirming(true);
    await restore(selected);
  }

  async function restore(source: Selected) {
    let vaultKey: CryptoKey;
    try {
      vaultKey = getVaultKey();
    } catch (error) {
      return setPhase({ step: "form", error: vaultSessionMessage(error) });
    }
    setPhase({ step: "working", progress: null });
    try {
      const report = await restoreFromBackup({
        supabase: createClient(),
        userId,
        vaultKey,
        text: source.text,
        password,
        mode,
        onProgress: (progress) => setPhase({ step: "working", progress }),
      });
      setPassword("");
      setPhase({ step: "done", report });
      void engine?.syncNow().catch(() => undefined);
      if (report.complete) toast.success("Backup restored");
      else toast.warning("Backup partly restored", { description: `${plural(report.failures.length, "entry", "entries")} couldn't be restored.` });
    } catch (error) {
      if (isBackupError(error) && error.code === "wrong_password") return setPhase({ step: "form", passwordError: error.message });
      logError("restore", error);
      const message = isBackupError(error) || error instanceof BackupServiceError ? error.message : "The backup couldn't be restored. Try again.";
      setPhase({ step: "form", error: message });
    }
  }

  return (
    <SettingsOverlay
      open
      onOpenChange={onOpenChange}
      title="Restore from backup"
      description="Adds the items and files from a .vaultbackup file to this vault."
      action={phase.step === "done" ? undefined : { formId: FORM_ID, label: "Restore", pendingLabel: "Restoring…", pending: working }}
    >
      {phase.step === "done" ? (
        <RestoreReportView report={phase.report} />
      ) : (
        <form id={FORM_ID} onSubmit={handleSubmit} className="space-y-4" noValidate>
          {phase.step === "form" && phase.error && <FormMessage tone="error">{phase.error}</FormMessage>}
          <FormField id="backup-restore-file" label="Backup file" error={phase.step === "form" ? phase.fileError : undefined}>
            <label
              htmlFor="backup-restore-file"
              className={cn(
                "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-dashed bg-subtle px-3 py-3 text-sm transition-colors duration-150 hover:border-foreground/20 has-focus-visible:ring-2 has-focus-visible:ring-ring",
                working && "pointer-events-none opacity-60",
              )}
            >
              <FileUp className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{selected ? selected.name : "Choose a .vaultbackup file"}</span>
                {selected && (
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {formatBytes(selected.size)} · {plural(selected.summary.itemCount, "item")} · {plural(selected.summary.attachmentCount, "file")} (
                    {formatBytes(selected.summary.attachmentBytes)}) · made {formatDateTime(selected.summary.createdAt)}
                  </span>
                )}
              </span>
              <input
                id="backup-restore-file"
                type="file"
                accept={`${BACKUP_EXTENSION},application/json`}
                className="sr-only"
                disabled={working}
                onChange={(event) => void handleFile(event)}
                aria-invalid={Boolean(phase.step === "form" && phase.fileError) || undefined}
              />
            </label>
          </FormField>
          <FormField
            id="backup-restore-password"
            label="Backup master password"
            hint="The master password you had when the backup was made."
            error={phase.step === "form" ? phase.passwordError : undefined}
          >
            <PasswordInput
              id="backup-restore-password"
              name="backup-master-password"
              autoComplete="off"
              required
              disabled={working}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (phase.step === "form" && phase.passwordError) setPhase({ step: "form" });
              }}
              error={phase.step === "form" ? phase.passwordError : undefined}
              className="font-mono"
            />
          </FormField>
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">When an item already exists</p>
            <SegmentedControl label="When an item already exists" options={MODES} value={mode} onValueChange={setMode} />
            <p className="text-xs text-muted-foreground">
              {mode === "skip-existing"
                ? "Items already in your vault are left as they are."
                : "Items already in your vault are replaced with the backup copy. The old version is saved."}
            </p>
          </div>
          {working && <BackupProgress kind="restore" progress={phase.progress} />}
          {selected && !working && (
            <p className="rounded-lg border bg-subtle px-3 py-2.5 text-xs/5 text-muted-foreground">
              Counts are read from the file and are confirmed only after the password check. A modified file is rejected before anything
              is written.
            </p>
          )}
        </form>
      )}
      <ConfirmDeleteDialog
        open={largeFile !== null}
        onOpenChange={(open) => !open && setLargeFile(null)}
        title="Open this large backup?"
        description={`This file is ${formatBytes(largeFile?.size ?? 0)}. Opening it needs a lot of memory and may close Vault on a phone. A computer is safer.`}
        confirmLabel="Open backup"
        tone="default"
        onConfirm={() => {
          const file = largeFile;
          setLargeFile(null);
          if (file) void openFile(file);
        }}
      />
      <ConfirmDeleteDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Replace items with the backup?"
        description="Items you changed since this backup will be replaced with the older copy."
        confirmLabel="Replace items"
        onConfirm={() => {
          setConfirming(false);
          if (selected) void restore(selected);
        }}
      />
    </SettingsOverlay>
  );
}

export function BackupRestoreDialog({ open, ...props }: BackupRestoreDialogProps) {
  return open ? <BackupRestoreOverlay {...props} /> : null;
}
