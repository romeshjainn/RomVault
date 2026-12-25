"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Car, CircleAlert, Plus } from "lucide-react";
import { toast } from "sonner";
import { haptic } from "@/lib/haptics";
import type { Vehicle } from "@/lib/types";
import { plural } from "@/lib/format";
import { getLicence, isShareLive } from "@/lib/selectors";
import { useVault, useTrackAccess } from "@/lib/vault-store";
import { getRenewals, isMissingPaper, needsAttention, vehicleName, type Renewal } from "@/lib/vehicles";
import { Button } from "@/components/ui/button";
import { toastWithUndo } from "@/components/common/undo-toast";
import { EmptyState } from "@/components/common/empty-state";
import { LicenceSheet } from "@/components/vehicles/licence-sheet";
import type { RenewalUpdate } from "@/components/vehicles/renewal-form";
import { RenewalFormOverlay } from "@/components/vehicles/renewal-form-overlay";
import { VehicleActions } from "@/components/vehicles/vehicle-actions";
import { VehicleFormOverlay } from "@/components/vehicles/vehicle-form-overlay";
import { VehicleOverview } from "@/components/vehicles/vehicle-overview";
import { VehicleSlider } from "@/components/vehicles/vehicle-slider";

type VehicleGarageProps = { initialId?: string; startAdding?: boolean };

export function VehicleGarage({ initialId, startAdding = false }: VehicleGarageProps) {
  const vault = useVault();
  const { vehicles, actions } = vault;
  const licence = getLicence(vault);

  const [activeId, setActiveId] = useState(initialId);
  const [formOpen, setFormOpen] = useState(startAdding);
  const [editingId, setEditingId] = useState<string>();
  const [renewing, setRenewing] = useState<Renewal["key"]>();
  const [renewOpen, setRenewOpen] = useState(false);
  const [prevParams, setPrevParams] = useState({ initialId, startAdding });

  if (prevParams.initialId !== initialId || prevParams.startAdding !== startAdding) {
    setPrevParams({ initialId, startAdding });
    if (initialId) setActiveId(initialId);
    if (startAdding) {
      setEditingId(undefined);
      setFormOpen(true);
    }
  }

  const router = useRouter();
  const addConsumed = startAdding && !formOpen;
  useEffect(() => {
    if (addConsumed) router.replace("/vehicle", { scroll: false });
  }, [addConsumed, router]);

  const foundIndex = vehicles.findIndex((vehicle) => vehicle.id === activeId);
  const activeIndex = foundIndex === -1 ? 0 : foundIndex;
  const active = vehicles[activeIndex];
  useTrackAccess("vehicles", active?.id);
  const editing = vehicles.find((vehicle) => vehicle.id === editingId);
  const renewals = vehicles.flatMap((vehicle) => getRenewals(vehicle, vault.documents));
  const attention = renewals.filter(needsAttention).length;
  const missing = renewals.filter(isMissingPaper).length;
  const missingLink = Boolean(initialId) && activeId === initialId && foundIndex === -1;

  const missingNotice = missingLink && (
    <p role="status" className="flex items-center gap-2 rounded-lg bg-subtle px-3 py-2.5 text-sm text-muted-foreground">
      <CircleAlert className="size-4 shrink-0" aria-hidden />
      That vehicle isn&apos;t in your vault any more. It may have been deleted.
    </p>
  );

  function openAdd() {
    setEditingId(undefined);
    setFormOpen(true);
  }

  function openEdit() {
    setEditingId(active?.id);
    setFormOpen(true);
  }

  function openRenewal(key: Renewal["key"]) {
    setRenewing(key);
    setRenewOpen(true);
  }

  function saveRenewal(update: RenewalUpdate) {
    if (!active) return;
    const next = update(active);
    actions.save("vehicles", next);
    setRenewOpen(false);
    haptic("success");
    toast.success(`${vehicleName(next)} saved`);
  }

  function handleSave(vehicle: Vehicle) {
    const isNew = !vehicles.some((item) => item.id === vehicle.id);
    actions.save("vehicles", vehicle);
    setActiveId(vehicle.id);
    setFormOpen(false);
    haptic("success");
    toast.success(isNew ? `${vehicleName(vehicle)} added` : `${vehicleName(vehicle)} saved`);
  }

  function deleteVehicle(target: Vehicle) {
    const index = vehicles.findIndex((vehicle) => vehicle.id === target.id);
    const neighbour = vehicles[index + 1] ?? vehicles[index - 1];
    setActiveId(neighbour?.id);
    const files = target.documents.length;
    const paperIds = new Set(target.documents.map((paper) => paper.id));
    const links = vault.shares.filter((share) => isShareLive(share) && share.documentIds.some((id) => paperIds.has(id)));
    const undos = [actions.remove("vehicles", target.id), ...links.map((share) => actions.remove("shares", share.id))];
    const notes = [
      files > 0 ? `${plural(files, "attached file")} deleted with it` : "",
      links.length > 0 ? `${plural(links.length, "share link")} to its papers revoked` : "",
    ].filter(Boolean);
    toastWithUndo(
      `${vehicleName(target)} deleted`,
      () => {
        undos.forEach((undo) => undo());
        setActiveId(target.id);
      },
      notes.join(". ") || undefined,
    );
  }

  const overlays = (
    <>
      <VehicleFormOverlay
        open={formOpen}
        onOpenChange={setFormOpen}
        vehicle={editing}
        nextIndex={vehicles.length}
        onSave={handleSave}
      />
    </>
  );

  if (!active) {
    return (
      <>
        {missingNotice}
        <EmptyState
          icon={Car}
          title="Your garage is empty"
          description="Add your car or bike to keep its RC, insurance and PUC in one place, with renewals flagged before they expire."
        >
          <Button className="h-11 px-4 md:h-9" onClick={openAdd}>
            <Plus aria-hidden />
            Add vehicle
          </Button>
        </EmptyState>
        {overlays}
      </>
    );
  }

  return (
    <div className="space-y-6 md:space-y-8">
      {missingNotice}
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold tracking-tight md:text-lg">Your garage</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {plural(vehicles.length, "vehicle")}
              {attention > 0 ? ` · ${attention} ${attention === 1 ? "renewal needs" : "renewals need"} attention` : missing > 0 ? ` · ${plural(missing, "date")} not added` : " · all papers in order"}
            </p>
          </div>
          <div className="flex gap-2">
            {licence && <LicenceSheet licence={licence} />}
            <Button className="max-md:hidden h-11 px-3 md:h-9" onClick={openAdd}>
              <Plus aria-hidden />
              Add vehicle
            </Button>
          </div>
        </div>

        <VehicleSlider vehicles={vehicles} activeIndex={activeIndex} onActiveChange={(index) => setActiveId(vehicles[index]?.id)} onAdd={openAdd} />
      </div>

      <div key={active.id} className="space-y-6 border-t pt-6 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200 md:pt-8">
        <section aria-label={`${vehicleName(active)} summary`} className="flex items-center justify-between gap-3">
          <h2 className="min-w-0 flex-1 truncate text-base font-semibold tracking-tight md:text-lg">{vehicleName(active)}</h2>
          <VehicleActions
            vehicle={active}
            onEdit={openEdit}
            onDelete={() => deleteVehicle(active)}
          />
        </section>

        <VehicleOverview vehicle={active} onEdit={openRenewal} />
      </div>

      {overlays}
      <RenewalFormOverlay open={renewOpen} onOpenChange={setRenewOpen} vehicle={active} renewal={renewing} onSave={saveRenewal} />
    </div>
  );
}
