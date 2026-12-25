"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { CircleCheck, CloudDownload, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { downloadAttachmentCiphertext } from "@/lib/files/attachments";
import type { DocumentFile } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { storedFileRef } from "@/components/files/attachment-ref";
import { fileErrorMessage } from "@/components/files/file-errors";
import { notifyOfflineChanged, offlineRevision, subscribeOffline } from "@/components/files/offline-changes";
import { useFilesContext } from "@/components/files/use-files-context";

export function OfflineFileToggle({ file }: { file: DocumentFile }) {
  const { cache, userId, supabase } = useFilesContext();
  const [state, setState] = useState<"unknown" | "online" | "saving" | "offline">("unknown");
  const attachment = storedFileRef(file);
  const revision = useSyncExternalStore(subscribeOffline, offlineRevision, offlineRevision);

  useEffect(() => {
    if (!cache) return;
    let active = true;
    cache.get(file.id).then(
      (cached) => active && setState(cached ? "offline" : "online"),
      () => undefined
    );
    return () => {
      active = false;
    };
  }, [cache, file.id, revision]);

  if (!cache || !userId || !attachment || state === "unknown") return null;

  if (state === "offline") {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <CircleCheck className="size-3.5 text-success" aria-hidden />
        Available offline
      </p>
    );
  }

  async function makeAvailable() {
    if (!cache || !userId || !attachment) return;
    setState("saving");
    try {
      await downloadAttachmentCiphertext({ attachment, userId, supabase, cache });
      setState((await cache.get(file.id)) ? "offline" : "online");
      notifyOfflineChanged();
    } catch (error) {
      setState("online");
      toast.error(fileErrorMessage(error));
    }
  }

  return (
    <Button variant="outline" className="h-11 bg-card md:h-8" disabled={state === "saving"} onClick={makeAvailable}>
      {state === "saving" ? <Loader2 className="motion-safe:animate-spin" aria-hidden /> : <CloudDownload aria-hidden />}
      Make available offline
    </Button>
  );
}
