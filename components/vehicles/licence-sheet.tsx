"use client";

import { useState } from "react";
import { IdCard, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import type { VaultDocument } from "@/lib/types";
import { lastFour, needsRenewal } from "@/lib/format";
import { documentExpiryStatus } from "@/lib/document-types";
import { renewalToneStyles } from "@/lib/vehicles";
import { Button } from "@/components/ui/button";
import { VehiclePaperSheet } from "@/components/vehicles/vehicle-paper-sheet";

type LicenceSheetProps = { licence: VaultDocument };

export function LicenceSheet({ licence }: LicenceSheetProps) {
  const [open, setOpen] = useState(false);
  const status = documentExpiryStatus(licence);
  const tone = renewalToneStyles[status?.tone ?? "missing"];
  const ending = lastFour(licence.number);

  return (
    <>
      <Button
        variant="outline"
        aria-label={`Driving licence ending ${ending}${status ? `, ${status.label}` : ""}`}
        onClick={() => setOpen(true)}
        className="h-11 gap-2 px-3 md:h-9"
      >
        <IdCard aria-hidden />
        Licence
        <span className="font-mono text-xs text-muted-foreground tabular-nums">••{ending}</span>
        {needsRenewal(status?.tone) && <TriangleAlert className={cn("size-3.5", tone.text)} aria-hidden />}
      </Button>
      <VehiclePaperSheet document={licence} open={open} onOpenChange={setOpen} />
    </>
  );
}
