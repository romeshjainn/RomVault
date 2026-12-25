"use client";

import type { Vehicle } from "@/lib/types";
import { vehicleName, type Renewal } from "@/lib/vehicles";
import { FormOverlay } from "@/components/common/form-overlay";
import { RenewalForm, type RenewalUpdate } from "@/components/vehicles/renewal-form";

type RenewalFormOverlayProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vehicle: Vehicle;
  renewal?: Renewal["key"];
  onSave: (update: RenewalUpdate) => void;
};

const FORM_ID = "vehicle-renewal-form";

export const renewalTitles: Record<Renewal["key"], string> = {
  insurance: "Renew insurance",
  puc: "Renew PUC",
  registration: "Renew registration",
  service: "Update service date",
};

export function RenewalFormOverlay({ open, onOpenChange, vehicle, renewal, onSave }: RenewalFormOverlayProps) {
  return (
    <FormOverlay
      open={open && Boolean(renewal)}
      onOpenChange={onOpenChange}
      title={renewal ? renewalTitles[renewal] : "Renew"}
      description={vehicleName(vehicle)}
      formId={FORM_ID}
      submitLabel="Save"
    >
      {renewal && <RenewalForm key={`${vehicle.id}-${renewal}`} id={FORM_ID} vehicle={vehicle} renewal={renewal} onSave={onSave} />}
    </FormOverlay>
  );
}
