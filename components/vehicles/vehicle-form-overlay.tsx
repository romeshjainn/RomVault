"use client";

import type { Vehicle } from "@/lib/types";
import { vehicleName, type Renewal } from "@/lib/vehicles";
import { FormOverlay } from "@/components/common/form-overlay";
import { VehicleForm } from "@/components/vehicles/vehicle-form";

type VehicleFormOverlayProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vehicle?: Vehicle;
  nextIndex?: number;
  focus?: Renewal["key"];
  onSave: (vehicle: Vehicle) => void;
};

const FORM_ID = "vehicle-form";

export function VehicleFormOverlay({ open, onOpenChange, vehicle, nextIndex, focus, onSave }: VehicleFormOverlayProps) {
  return (
    <FormOverlay
      open={open}
      onOpenChange={onOpenChange}
      title={vehicle ? `Edit ${vehicleName(vehicle)}` : "Add vehicle"}
      description={vehicle ? "Update details and renewal dates." : "Just the essentials. Add RC, insurance and other papers after saving."}
      formId={FORM_ID}
      submitLabel={vehicle ? "Save changes" : "Add vehicle"}
    >
      <VehicleForm key={vehicle?.id ?? "new"} id={FORM_ID} vehicle={vehicle} nextIndex={nextIndex} focus={focus} onSave={onSave} />
    </FormOverlay>
  );
}
