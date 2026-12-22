"use client";

import { cn } from "@/lib/utils";
import type { CardNetwork } from "@/lib/types";
import { networkLabels, networkShortLabels } from "@/lib/cards";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type CardNetworkFieldProps = {
  idPrefix: string;
  network?: CardNetwork;
  detected: boolean;
  optional?: boolean;
  networkError?: string;
  hint?: string;
  onChange: (network: CardNetwork) => void;
};

export function cardNetworkId(idPrefix: string) {
  return `${idPrefix}-network`;
}

export function CardNetworkField({ idPrefix, network, detected, optional, networkError, hint, onChange }: CardNetworkFieldProps) {
  const networks = Object.keys(networkLabels) as CardNetwork[];

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div role="group" aria-labelledby={`${idPrefix}-network-label`} className="space-y-1.5 sm:col-span-2">
        <span id={`${idPrefix}-network-label`} className="text-xs font-medium text-muted-foreground">
          Network
          {optional && <span className="font-normal"> · optional</span>}
        </span>
        <ToggleGroup
          id={cardNetworkId(idPrefix)}
          type="single"
          variant="outline"
          value={network ?? ""}
          onValueChange={(value) => value && onChange(value as CardNetwork)}
          aria-invalid={Boolean(networkError)}
          aria-describedby={`${idPrefix}-network-message`}
          className={cn("w-full flex-wrap", networkError && "rounded-lg ring-1 ring-destructive")}
        >
          {networks.map((item) => (
            <ToggleGroupItem key={item} value={item} aria-label={networkLabels[item]} className="h-11 min-w-22 flex-1 px-2 md:h-9">
              {networkShortLabels[item]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {networkError ? (
          <p id={`${idPrefix}-network-message`} role="alert" className="text-xs text-destructive">
            {networkError}
          </p>
        ) : (
          <p id={`${idPrefix}-network-message`} className="text-xs text-muted-foreground">
            {hint ?? (detected ? "Detected from the card number. Change it if it looks wrong." : "Choose the one printed on your card.")}
          </p>
        )}
      </div>
    </div>
  );
}
