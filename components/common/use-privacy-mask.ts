"use client";

import { useSyncExternalStore } from "react";
import { getPrivacyMaskOverride, isPrivacyMasked, setPrivacyMask, subscribePrivacyMask } from "@/lib/privacy-mask";
import { useVault } from "@/lib/vault-store";

const noOverride = () => null;

export function usePrivacyMask() {
  const base = useVault().preferences.maskByDefault;
  const current = useSyncExternalStore(subscribePrivacyMask, getPrivacyMaskOverride, noOverride);
  const masked = isPrivacyMasked(base, current);
  return [masked, () => setPrivacyMask(base, !masked)] as const;
}
