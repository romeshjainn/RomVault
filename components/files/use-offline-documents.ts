"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { DocumentFile, VaultDocument } from "@/lib/types";
import { storedFileRef } from "@/components/files/attachment-ref";
import { offlineRevision, subscribeOffline } from "@/components/files/offline-changes";
import { useFilesContext } from "@/components/files/use-files-context";

export function useOfflineDocuments(documents: Pick<VaultDocument, "id" | "files">[]): ReadonlySet<string> {
  const { cache } = useFilesContext();
  const revision = useSyncExternalStore(subscribeOffline, offlineRevision, offlineRevision);
  const [offline, setOffline] = useState<string[]>([]);
  const signature = JSON.stringify(documents.map((doc) => [doc.id, doc.files.map((file: DocumentFile) => (storedFileRef(file) ? file.id : null))]));

  useEffect(() => {
    if (!cache) return;
    let active = true;
    const entries = JSON.parse(signature) as [string, (string | null)[]][];
    void Promise.all(
      entries.map(async ([id, fileIds]) => {
        if (fileIds.length === 0) return null;
        for (const fileId of fileIds) {
          if (!fileId || !(await cache.get(fileId))) return null;
        }
        return id;
      })
    ).then(
      (ids) => active && setOffline(ids.filter((id): id is string => id !== null)),
      () => undefined
    );
    return () => {
      active = false;
    };
  }, [cache, signature, revision]);

  return useMemo(() => new Set(offline), [offline]);
}
