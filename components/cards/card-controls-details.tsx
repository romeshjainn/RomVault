import { cn } from "@/lib/utils";
import type { CardControls, CardLimits } from "@/lib/types";
import { formatInr } from "@/lib/format";
import { CARD_CONTROL_ROWS } from "@/components/cards/card-controls-fields";
import { AddDetailsButton } from "@/components/finance/add-details-button";

type CardControlsDetailsProps = { card: CardLimits & { contactless: boolean; controls?: CardControls }; onAdd: () => void };

export function CardControlsDetails({ card, onAdd }: CardControlsDetailsProps) {
  const rows = CARD_CONTROL_ROWS.map(({ key, title, limit }) => ({
    key,
    title,
    enabled: key === "contactless" ? card.contactless : card.controls?.[key],
    amount: limit ? card[limit] : undefined,
  }));
  const set = rows.filter((row) => row.enabled !== undefined || row.amount !== undefined);
  const empty = card.upiLimit === undefined && set.every((row) => row.key === "contactless" && !row.enabled && row.amount === undefined);
  const complete = card.upiLimit !== undefined && set.length === rows.length;

  return (
    <>
      {!empty && (
        <dl className="divide-y">
          {set.map(({ key, title, enabled, amount }) => (
            <div key={key} className="flex min-h-12 items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <dt className="text-sm font-medium">{title}</dt>
                {amount !== undefined && <dd className="mt-0.5 font-mono text-xs tabular-nums text-muted-foreground">Limit {formatInr(amount)}</dd>}
              </div>
              {enabled !== undefined && (
                <dd className={cn("shrink-0 text-sm font-medium", enabled ? "text-success" : "text-muted-foreground")}>{enabled ? "On" : "Off"}</dd>
              )}
            </div>
          ))}
          {card.upiLimit !== undefined && (
            <div className="flex min-h-12 items-center justify-between gap-3 py-2">
              <dt className="text-sm font-medium">UPI transaction limit</dt>
              <dd className="shrink-0 font-mono text-sm tabular-nums">{formatInr(card.upiLimit)}</dd>
            </div>
          )}
        </dl>
      )}
      {!complete && <AddDetailsButton label="Add controls and limits" onClick={onAdd} />}
    </>
  );
}
