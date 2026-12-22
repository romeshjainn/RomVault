"use client";

import { useCallback } from "react";
import { useVault } from "@/lib/vault-store";
import { MaskedValue } from "@/components/common/masked-value";
import type { FieldSpec } from "@/components/finance/field-list";

export function useCardNumberField(collection: "debitCards" | "creditCards", card: { id: string; number: string }): FieldSpec {
  const { actions } = useVault();
  const reveal = useCallback(() => actions.reveal(collection, card.id).then((item) => item?.number ?? null), [actions, collection, card.id]);

  return {
    id: "number",
    label: "Card number",
    node: card.number ? <MaskedValue value={card.number} label="Card number" reveal={reveal} className="-mr-1.5" /> : undefined,
    optional: true,
  };
}
