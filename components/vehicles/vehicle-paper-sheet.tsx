"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { Share, VaultDocument } from "@/lib/types";
import { allDocumentTags } from "@/lib/document-types";
import { haptic } from "@/lib/haptics";
import { useVault } from "@/lib/vault-store";
import { FormOverlay } from "@/components/common/form-overlay";
import { DocumentDetailSheet } from "@/components/documents/document-detail-sheet";
import { DocumentForm } from "@/components/documents/document-form";
import { ShareDocumentSheet } from "@/components/documents/share-document-sheet";
import { useSaveDocument } from "@/components/documents/use-save-document";
import { useDownloadFiles } from "@/components/files/use-download-files";
import { RevokeShareDialog } from "@/components/shared/revoke-share-dialog";

type Panel = "detail" | "edit" | "share" | "revoke";

type VehiclePaperSheetProps = {
  document: VaultDocument | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

const FORM_ID = "vehicle-paper-form";
const OVERLAY_EXIT_MS = 200;

export function VehiclePaperSheet({ document, open, onOpenChange }: VehiclePaperSheetProps) {
  const { documents, profile, actions } = useVault();
  const downloadFiles = useDownloadFiles();
  const saveDocument = useSaveDocument();
  const [panel, setPanel] = useState<Panel | null>("detail");
  const [formKey, setFormKey] = useState(0);
  const [shareKey, setShareKey] = useState(0);
  const [revoking, setRevoking] = useState<Share | null>(null);

  function switchTo(next: Panel) {
    setPanel(null);
    window.setTimeout(() => setPanel(next), OVERLAY_EXIT_MS);
  }

  return (
    <>
      <DocumentDetailSheet
        document={document}
        open={open && panel === "detail"}
        onOpenChange={onOpenChange}
        onNavigate={() => onOpenChange(false)}
        onEdit={() => {
          setFormKey((key) => key + 1);
          switchTo("edit");
        }}
        onShare={() => {
          setShareKey((key) => key + 1);
          switchTo("share");
        }}
        onDownload={() => document && void downloadFiles(document.files)}
      />
      {document && (
        <FormOverlay
          open={open && panel === "edit"}
          onOpenChange={(isOpen) => !isOpen && switchTo("detail")}
          title={`Edit ${document.title}`}
          formId={FORM_ID}
          submitLabel="Save changes"
        >
          <DocumentForm
            key={formKey}
            id={FORM_ID}
            document={document}
            holder={profile.name}
            tagSuggestions={allDocumentTags(documents)}
            onSubmit={(next, { linkedIds }) => {
              saveDocument(next, linkedIds);
              haptic("success");
              toast.success(`${next.title} saved`);
              switchTo("detail");
            }}
          />
        </FormOverlay>
      )}
      {document && shareKey > 0 && (
        <ShareDocumentSheet
          key={shareKey}
          documents={[document]}
          open={open && panel === "share"}
          onOpenChange={(isOpen) => !isOpen && switchTo("detail")}
          onRevoke={(share) => {
            setRevoking(share);
            switchTo("revoke");
          }}
        />
      )}
      <RevokeShareDialog
        share={revoking}
        documents={document ? [document] : []}
        open={open && panel === "revoke"}
        onOpenChange={(isOpen) => !isOpen && switchTo("share")}
        onConfirm={async () => {
          if (!revoking) return;
          await actions.revokeShare(revoking.id);
          toast.success("Link revoked", { description: "It no longer opens for anyone." });
        }}
      />
    </>
  );
}
