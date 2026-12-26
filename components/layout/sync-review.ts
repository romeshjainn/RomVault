import type { ConflictNotice, VaultState } from "@/lib/vault-store";
import { describeRef, hrefForItem, isItemRef } from "@/lib/relations";
import { extraSearchItems } from "@/components/layout/vault-search-extras";

const OTHER_TITLES: Partial<Record<ConflictNotice["collection"], string>> = {
  transactions: "Money history",
  profile: "Personal details",
  preferences: "App settings",
};

const BALANCE_COLLECTIONS: readonly ConflictNotice["collection"][] = ["bankAccounts", "creditCards", "holdings"];

export function balanceMayBeReplaced({ collection, winner }: ConflictNotice) {
  return winner === "server" && BALANCE_COLLECTIONS.includes(collection);
}

export function describeConflict(state: VaultState, notice: ConflictNotice): { title: string; href?: string } {
  const ref = { collection: notice.collection, id: notice.id };
  if (isItemRef(ref)) {
    const described = describeRef(state, ref);
    return described ? { title: described.title, href: hrefForItem(ref) } : { title: "Deleted item" };
  }
  const other = OTHER_TITLES[notice.collection];
  if (other) return { title: other };
  const item = extraSearchItems(state)
    .flatMap((group) => group.items)
    .find((entry) => entry.key === `${notice.collection}:${notice.id}`);
  return item ? { title: item.title, href: item.href } : { title: "Deleted item" };
}
