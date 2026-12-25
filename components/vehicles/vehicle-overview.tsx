"use client";

import { CircleAlert, CircleCheck, FileBadge, Gauge, Leaf, ListPlus, ShieldCheck, Wrench } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Vehicle } from "@/lib/types";
import { documentExpiryStatus } from "@/lib/document-types";
import { formatDate } from "@/lib/format";
import { getLicence } from "@/lib/selectors";
import { useVault } from "@/lib/vault-store";
import { formatKm, getRenewals, getSpecFields, licenceCover, renewalToneStyles, type Renewal } from "@/lib/vehicles";
import { DetailAccordion, DetailAccordionSection } from "@/components/common/detail-accordion";
import { DetailRows, type DetailRow } from "@/components/vehicles/detail-rows";
import { RenewalsStrip } from "@/components/vehicles/renewals-strip";
import { VehicleDocuments } from "@/components/vehicles/vehicle-documents";
import { RelatedItemsSection } from "@/components/relations/related-items-section";

type VehicleOverviewProps = { vehicle: Vehicle; onEdit?: (key: Renewal["key"]) => void } & React.ComponentProps<"div">;

const saved = (rows: DetailRow[]) => rows.filter((row) => row.value);

function RenewalMeta({ renewal }: { renewal?: Renewal }) {
  if (!renewal) return null;
  return <span className={cn(renewal.tone !== "valid" && renewalToneStyles[renewal.tone].text)}>{renewal.status}</span>;
}

export function VehicleOverview({ vehicle, onEdit, className, ...props }: VehicleOverviewProps) {
  const vault = useVault();
  const licence = getLicence(vault);
  const { registration, ownership, insurance, puc, service } = vehicle;
  const renewals = getRenewals(vehicle, vault.documents);
  const find = (key: Renewal["key"]) => renewals.find((renewal) => renewal.key === key);
  const vehicleClass = registration.vehicleClass;
  const cover = licenceCover(licence && { classes: licence.values.classes, expired: documentExpiryStatus(licence)?.tone === "expired" }, vehicleClass);

  const serviceRows = saved([
    { label: "Odometer", value: service.odometerKm !== undefined ? formatKm(service.odometerKm) : undefined, mono: true },
    { label: "Last service", value: service.lastServiceOn && formatDate(service.lastServiceOn), mono: true },
    { label: "Next service", value: service.nextServiceOn && formatDate(service.nextServiceOn), mono: true },
    { label: "Workshop", value: service.workshop },
  ]);

  return (
    <div className={cn("space-y-6", className)} {...props}>
      <RenewalsStrip renewals={renewals} onEdit={onEdit} />

      <VehicleDocuments vehicle={vehicle} />

      <RelatedItemsSection item={{ collection: "vehicles", id: vehicle.id }} title="Linked items" />

      <section aria-labelledby="vehicle-details-heading" className="space-y-2.5">
        <h3 id="vehicle-details-heading" className="text-base font-semibold">
          Details
        </h3>
        <DetailAccordion defaultValue={["registration"]}>
          <DetailAccordionSection value="registration" title="Registration" icon={FileBadge} meta={<RenewalMeta renewal={find("registration")} />}>
            <DetailRows
              rows={[
                { label: "Registration number", value: vehicle.registrationNumber, copy: true },
                { label: "Chassis number", value: registration.chassisNumber, sensitive: true },
                { label: "Engine number", value: registration.engineNumber, sensitive: true },
                { label: "Vehicle class", value: vehicleClass, mono: true },
                { label: "Valid till", value: registration.validTill && formatDate(registration.validTill), mono: true },
                { label: "Registered owner", value: ownership.owner },
                ...saved([
                  { label: "Registering RTO", value: registration.rto },
                  { label: "Registered on", value: registration.registeredOn && formatDate(registration.registeredOn), mono: true },
                  { label: "Owner number", value: ownership.serial },
                  { label: "Purchased on", value: ownership.purchasedOn && formatDate(ownership.purchasedOn), mono: true },
                  { label: "Dealer", value: ownership.dealer },
                  { label: "Vehicle loan (hypothecation)", value: ownership.financer },
                ]),
              ]}
            />
            {vehicleClass && (
              <p className="mt-2 flex items-center gap-2 border-t pt-3 text-sm text-muted-foreground">
                {cover.tone === "good" ? (
                  <CircleCheck className="size-4 shrink-0 text-success" aria-hidden />
                ) : (
                  <CircleAlert className={cn("size-4 shrink-0", cover.tone === "warning" && "text-warning")} aria-hidden />
                )}
                {cover.text}
              </p>
            )}
          </DetailAccordionSection>

          <DetailAccordionSection value="insurance" title="Insurance" icon={ShieldCheck} meta={<RenewalMeta renewal={find("insurance")} />}>
            <DetailRows
              rows={[
                { label: "Policy number", value: insurance.policyNumber, copy: true },
                { label: "Valid till", value: insurance.validTill && formatDate(insurance.validTill), mono: true },
                ...saved([
                  { label: "Insurer", value: insurance.provider },
                  { label: "Plan", value: insurance.plan },
                  { label: "No-claim bonus", value: insurance.ncb, mono: true },
                  { label: "Insured value (IDV)", value: insurance.idv, mono: true },
                  { label: "Premium", value: insurance.premium, mono: true },
                ]),
              ]}
            />
          </DetailAccordionSection>

          <DetailAccordionSection value="puc" title="Pollution certificate (PUC)" icon={Leaf} meta={<RenewalMeta renewal={find("puc")} />}>
            {vehicle.fuel === "Electric" ? (
              <p className="text-sm text-muted-foreground">Electric vehicles are exempt from PUC checks.</p>
            ) : (
              <DetailRows
                rows={[
                  { label: "Valid till", value: puc?.validTill && formatDate(puc.validTill), mono: true },
                  ...saved([
                    { label: "Certificate number", value: puc?.certificateNumber, copy: true },
                    { label: "Testing centre", value: puc?.centre },
                  ]),
                ]}
              />
            )}
          </DetailAccordionSection>

          {serviceRows.length > 0 && (
            <DetailAccordionSection value="service" title="Service" icon={Wrench} meta={<RenewalMeta renewal={find("service")} />}>
              <DetailRows rows={serviceRows} />
            </DetailAccordionSection>
          )}

          <DetailAccordionSection value="specs" title="Specs" icon={Gauge}>
            <DetailRows
              rows={saved([
                { label: "Variant", value: vehicle.variant },
                { label: "Year", value: vehicle.year ? String(vehicle.year) : undefined, mono: true },
                { label: "Fuel", value: vehicle.fuel },
                { label: "Colour", value: vehicle.colour },
                ...getSpecFields(vehicle.type, vehicle.fuel).map((spec) => ({ label: spec.label, value: vehicle.specs[spec.key] })),
              ])}
            />
          </DetailAccordionSection>

          {vehicle.customFields.length > 0 && (
            <DetailAccordionSection value="custom" title="Custom fields" icon={ListPlus} meta={vehicle.customFields.length}>
              <DetailRows rows={vehicle.customFields.map((field) => ({ label: field.label, value: field.value, copy: true }))} />
            </DetailAccordionSection>
          )}
        </DetailAccordion>
      </section>
    </div>
  );
}
