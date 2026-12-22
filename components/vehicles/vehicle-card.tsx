import { CircleAlert, CircleCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Vehicle } from "@/lib/types";
import { useVault } from "@/lib/vault-store";
import { getRenewals, getVehicleType, isMissingPaper, renewalToneStyles, urgentRenewal, vehicleName, vehicleTones } from "@/lib/vehicles";
import { NumberPlate } from "@/components/vehicles/number-plate";
import { VehicleIllustration } from "@/components/vehicles/vehicle-illustration";

type VehicleCardProps = { vehicle: Vehicle } & React.ComponentProps<"article">;

export function VehicleCard({ vehicle, className, ...props }: VehicleCardProps) {
  const type = getVehicleType(vehicle.type);
  const TypeIcon = type.icon;
  const { documents } = useVault();
  const renewals = getRenewals(vehicle, documents);
  const urgent = urgentRenewal(renewals);
  const missing = renewals.some(isMissingPaper);

  return (
    <article
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-xl border bg-card shadow-card transition-[border-color,box-shadow] duration-200 ease-out-quart",
        className,
      )}
      {...props}
    >
      <div className={cn("flex h-20 items-stretch justify-between gap-3 bg-current/8 pl-4", vehicleTones[vehicle.tone])}>
        <TypeIcon className="mt-4 size-5 text-current" aria-label={type.label} />
        <VehicleIllustration type={vehicle.type} className="w-28 shrink-0 self-end sm:w-32 xl:w-36" />
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <h3 className="truncate text-base font-semibold tracking-tight">{vehicleName(vehicle)}</h3>
        <NumberPlate number={vehicle.registrationNumber} kind={vehicle.fuel === "Electric" ? "electric" : "standard"} className="self-start" />
        <p className={cn("mt-auto flex items-center gap-1.5 border-t pt-3 text-xs font-medium", urgent ? renewalToneStyles[urgent.tone].text : "text-muted-foreground")}>
          {urgent ? (
            <>
              <urgent.icon className="size-4 shrink-0" aria-hidden />
              <span className="truncate">
                {urgent.label}: {urgent.status}
              </span>
            </>
          ) : missing ? (
            <>
              <CircleAlert className="size-4 shrink-0" aria-hidden />
              Some dates not added
            </>
          ) : (
            <>
              <CircleCheck className="size-4 shrink-0 text-success" aria-hidden />
              Papers up to date
            </>
          )}
        </p>
      </div>
    </article>
  );
}
