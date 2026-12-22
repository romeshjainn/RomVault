"use client";

import { toast } from "sonner";
import type { DocumentFile, VaultDocument } from "@/lib/types";
import { plural } from "@/lib/format";
import { hasLink } from "@/lib/relations";
import { byId } from "@/lib/selectors";
import { useVault } from "@/lib/vault-store";
import { storedFileRef } from "@/components/files/attachment-ref";

export function useSaveDocument() {
  const { documents, actions } = useVault();

  function syncLinks(id: string, linkedIds: string[]) {
    const self = { collection: "documents" as const, id };
    for (const doc of documents) {
      if (doc.id === id || linkedIds.includes(doc.id)) continue;
      if (hasLink(doc.links, self) || hasLink(byId(documents, id)?.links, { collection: "documents", id: doc.id })) {
        actions.unlink(self, { collection: "documents", id: doc.id });
      }
    }
    const refs = linkedIds.map((docId) => ({ collection: "documents" as const, id: docId }));
    if (refs.length > 0) actions.link(self, refs);
  }

  function discardFiles(files: DocumentFile[]) {
    const ids = files.filter((file) => storedFileRef(file)).map((file) => file.id);
    if (ids.length === 0) return;
    void actions
      .discardAttachments(ids)
      .then((failed) => {
        if (failed > 0)
          toast.warning(`Couldn't delete ${plural(failed, "removed file")} yet`, { description: "Vault will try again the next time it syncs." });
      })
      .catch(() => undefined);
  }

  return function saveDocument(doc: VaultDocument, linkedIds: string[]) {
    const current = byId(documents, doc.id);
    const next: VaultDocument = current ? { ...doc, links: current.links, favorite: current.favorite } : doc;
    actions.save("documents", next);
    syncLinks(doc.id, linkedIds);
    if (current) discardFiles(current.files.filter((file) => !next.files.some((kept) => kept.id === file.id)));
  };
}
