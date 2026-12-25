import type { Share, VaultDocument, Vehicle } from "@/lib/types";
import { vehiclePaperDocument } from "@/lib/vehicles";

export type ShareSubjects = { documents: VaultDocument[]; hrefs: Record<string, string> };

export function shareSubjects(state: { documents: VaultDocument[]; vehicles: Vehicle[] }, share: Share): ShareSubjects {
  const hrefs: Record<string, string> = {};
  const documents = share.documentIds.flatMap((id) => {
    const document = state.documents.find((doc) => doc.id === id);
    if (document) return [document];
    for (const vehicle of state.vehicles) {
      const paper = vehicle.documents?.find((item) => item.id === id);
      if (!paper) continue;
      hrefs[id] = `/vehicle?id=${encodeURIComponent(vehicle.id)}`;
      return [vehiclePaperDocument(vehicle, paper)];
    }
    return [];
  });
  return { documents, hrefs };
}
