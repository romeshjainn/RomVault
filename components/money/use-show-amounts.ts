"use client";

import { useSyncExternalStore } from "react";
import { getShownAmountsOverride, setShownAmounts, shownAmounts, subscribeShownAmounts } from "@/lib/show-amounts";
import { usePrivacyMask } from "@/components/common/use-privacy-mask";

const noOverride = () => null;

export function useShowAmounts() {
  const [masked] = usePrivacyMask();
  const current = useSyncExternalStore(subscribeShownAmounts, getShownAmountsOverride, noOverride);
  const show = shownAmounts(masked, current);
  return [show, () => setShownAmounts(masked, !show)] as const;
}
