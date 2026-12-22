"use client";

import { useState } from "react";
import { ChevronRight, IdCard } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Vehicle, VaultDocument } from "@/lib/types";
import { documentTypeLabel, getDocumentType } from "@/lib/document-types";
import { formatDate, getExpiryStatus } from "@/lib/format";
import { readLinks } from "@/lib/relations";
import { getLicence } from "@/lib/selectors";
import { useVault } from "@/lib/vault-store";
import { renewalToneStyles } from "@/lib/vehicles";
import { VehiclePaperSheet } from "@/components/vehicles/vehicle-paper-sheet";

export function vehicleLinkedDocuments(vehicle: Pick<Vehicle, "links">, documents: VaultDocument[]) {
  const ids = readLinks(vehicle.links)
    .filter((ref) => ref.collection === "documents")
    .map((ref) => ref.id);
  return ids.flatMap((id) => documents.filter((doc) => doc.id === id));
}

export function VehicleLinkedPapers({ vehicle }: { vehicle: Vehicle }) {
  const vault = useVault();
  const [openId, setOpenId] = useState<string>();
  const licence = getLicence(vault);
  const linked = vehicleLinkedDocuments(vehicle, vault.documents).filter((doc) => doc.id !== licence?.id);
  const rows = [...(licence ? [licence] : []), ...linked];
  const current = rows.find((doc) => doc.id === openId);

  if (rows.length === 0) return null;

  return (
    <>
      {rows.map((doc) => {
        const config = getDocumentType(doc.type);
        const Icon = doc.id === licence?.id ? IdCard : config.icon;
        const status = getExpiryStatus(doc.expiresOn);
        return (
          <li key={doc.id}>
            <button
              type="button"
              onClick={() => setOpenId(doc.id)}
              aria-label={`Open ${doc.title}`}
              className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left outline-none transition-colors duration-150 hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", config.accent)}>
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{doc.title}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {doc.id === licence?.id ? "Driving licence" : documentTypeLabel(doc)} · From Documents
                  {doc.expiresOn && status?.tone === "valid" ? ` · Valid till ${formatDate(doc.expiresOn)}` : ""}
                </span>
              </span>
              {status && status.tone !== "valid" && (
                <span className={cn("shrink-0 text-xs font-medium", renewalToneStyles[status.tone].text)}>{status.label}</span>
              )}
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            </button>
          </li>
        );
      })}
      <VehiclePaperSheet document={current ?? null} open={Boolean(current)} onOpenChange={(isOpen) => !isOpen && setOpenId(undefined)} />
    </>
  );
}
