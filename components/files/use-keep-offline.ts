"use client";

import { useState } from "react";
import { toast } from "sonner";
import { downloadAttachmentCiphertext } from "@/lib/files/attachments";
import type { DocumentFile } from "@/lib/types";
import { storedFileRef } from "@/components/files/attachment-ref";
import { fileErrorMessage } from "@/components/files/file-errors";
import { notifyOfflineChanged } from "@/components/files/offline-changes";
import { useFilesContext } from "@/components/files/use-files-context";

export function useKeepOffline() {
  const { cache, userId, supabase } = useFilesContext();
  const [saving, setSaving] = useState(false);

  async function keep(files: DocumentFile[], title: string) {
    if (!cache || !userId) return;
    setSaving(true);
    const toastId = toast.loading(`Saving ${title} for offline use…`);
    try {
      for (const file of files) {
        const attachment = storedFileRef(file);
        if (attachment) await downloadAttachmentCiphertext({ attachment, userId, supabase, cache });
      }
      toast.success(`${title} is available offline`, { id: toastId });
    } catch (error) {
      toast.error(fileErrorMessage(error), { id: toastId });
    } finally {
      setSaving(false);
      notifyOfflineChanged();
    }
  }

  return { keep, saving, supported: Boolean(cache && userId) };
}
