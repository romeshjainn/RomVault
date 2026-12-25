"use client";

import { DetailOverlay } from "@/components/common/detail-overlay";
import { EssentialsContent } from "@/components/common/essentials-content";

type EssentialsSheetProps = { open: boolean; onOpenChange: (open: boolean) => void };

export function EssentialsSheet({ open, onOpenChange }: EssentialsSheetProps) {
  return (
    <DetailOverlay
      open={open}
      onOpenChange={onOpenChange}
      title="Essentials sheet"
      description="Choose the details to print for emergencies or family."
    >
      <EssentialsContent />
    </DetailOverlay>
  );
}
