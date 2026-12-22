"use client";

import { toast } from "sonner";
import { attachmentBlob, downloadAttachment } from "@/lib/files/attachments";
import type { DocumentFile } from "@/lib/types";
import { plural } from "@/lib/format";
import { storedFileRef } from "@/components/files/attachment-ref";
import { fileErrorMessage, isRetryableFileError } from "@/components/files/file-errors";
import { saveObjectUrl } from "@/components/files/save-file";
import { useFilesContext } from "@/components/files/use-files-context";

const REVOKE_AFTER_MS = 30_000;

export function useDownloadFiles() {
  const { userId, vaultKey, supabase } = useFilesContext();

  return async function downloadFiles(files: DocumentFile[]) {
    const stored = files.flatMap((file) => {
      const ref = storedFileRef(file);
      return ref ? [{ file, ref }] : [];
    });
    if (!stored.length) {
      toast.error("No files to download", { description: "There are no uploaded files here yet." });
      return;
    }
    if (!userId || !vaultKey) {
      toast.error("Unlock your vault to download");
      return;
    }
    const toastId = toast.loading(`Downloading ${plural(stored.length, "file")}`);
    let saved = 0;
    const failures: { file: DocumentFile; message: string; retryable: boolean }[] = [];
    for (const { file, ref } of stored) {
      try {
        const decrypted = await downloadAttachment({ attachment: ref, userId, vaultKey, supabase });
        const url = URL.createObjectURL(attachmentBlob(decrypted));
        const done = await saveObjectUrl(url, file.name);
        setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
        if (done) saved++;
        else failures.push({ file, message: "It couldn't be saved to this device.", retryable: true });
      } catch (error) {
        failures.push({ file, message: fileErrorMessage(error), retryable: isRetryableFileError(error) });
      }
    }
    if (failures.length === 0) {
      toast.success(`Saved ${plural(saved, "file")}`, { id: toastId });
      return;
    }
    const [first] = failures;
    const others = failures.length > 1 ? ` ${plural(failures.length - 1, "other file")} also failed.` : "";
    const retryable = failures.filter((failure) => failure.retryable).map((failure) => failure.file);
    toast.error(saved ? `Saved ${saved} of ${stored.length} files` : "Download failed", {
      id: toastId,
      description: `${first.file.name}: ${first.message}${others}`,
      action: retryable.length > 0 ? { label: "Retry failed", onClick: () => void downloadFiles(retryable) } : undefined,
    });
  };
}
