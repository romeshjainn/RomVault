"use client";

import { useCallback, useMemo } from "react";
import type { LucideIcon } from "lucide-react";
import { useVault } from "@/lib/vault-store";
import {
  addLinks,
  buildRelationIndex,
  describeItem,
  hrefForItem,
  hasLink,
  iconFor,
  readLinks,
  refKey,
  relatedOf,
  removeLink,
  tintFor,
  withLinks,
  type ItemRef,
  type LinkableState,
  type RelationIndex,
  type RelationOwner,
} from "@/lib/relations";

export type RelatedItem = {
  ref: ItemRef;
  key: string;
  title: string;
  subtitle: string;
  reasons: string[];
  linked: boolean;
  href: string;
  icon: LucideIcon;
  tint: string;
};

export function useLinkableState(): LinkableState {
  const { documents, vehicles, bankAccounts, debitCards, creditCards, credentials, contacts, notes } = useVault();
  return useMemo(
    () => ({ documents, vehicles, bankAccounts, debitCards, creditCards, credentials, contacts, notes }),
    [documents, vehicles, bankAccounts, debitCards, creditCards, credentials, contacts, notes]
  );
}

export function useRelationIndex(): RelationIndex {
  const state = useLinkableState();
  return useMemo(() => buildRelationIndex(state), [state]);
}

export function useRelations(ref: RelationOwner | null) {
  const state = useLinkableState();
  const index = useMemo(() => buildRelationIndex(state), [state]);
  const { actions, reminders } = useVault();
  const collection = ref?.collection;
  const id = ref?.id;
  const reminder = collection === "reminders" ? reminders.find((entry) => entry.id === id) : undefined;

  const related = useMemo<RelatedItem[]>(() => {
    if (!collection || !id) return [];
    const relations =
      collection === "reminders"
        ? readLinks(reminder?.links).map((link) => ({ ref: link, linked: true, reasons: [] }))
        : relatedOf(index, { collection, id });
    return relations.flatMap((relation) => {
      const key = `${relation.ref.collection}:${relation.ref.id}`;
      const item = index.items.get(key);
      if (!item) return [];
      const { title, subtitle } = describeItem(state, relation.ref.collection, item);
      return [
        {
          ref: relation.ref,
          key,
          title,
          subtitle,
          reasons: relation.reasons,
          linked: relation.linked,
          href: hrefForItem(relation.ref),
          icon: iconFor(relation.ref.collection),
          tint: tintFor(relation.ref.collection),
        },
      ];
    });
  }, [index, state, collection, id, reminder]);

  const self = reminder ?? (collection && id ? index.items.get(`${collection}:${id}`) : undefined);
  const exists = self !== undefined;
  const linkCount = readLinks(self?.links).length;

  const link = useCallback(
    (refs: ItemRef[]) => {
      if (!collection || !id) return 0;
      if (collection !== "reminders") return actions.link({ collection, id }, refs);
      if (!reminder) return 0;
      const current = readLinks(reminder.links);
      const next = addLinks(current, { collection, id }, refs.filter((target) => index.items.has(refKey(target))));
      if (next.length > current.length) actions.save("reminders", withLinks(reminder, next));
      return next.length - current.length;
    },
    [actions, collection, id, index, reminder]
  );

  const unlink = useCallback(
    (other: ItemRef) => {
      if (!collection || !id) return () => undefined;
      if (collection !== "reminders") return actions.unlink({ collection, id }, other);
      if (!reminder) return () => undefined;
      actions.save("reminders", withLinks(reminder, removeLink(reminder.links, other)));
      return () => {
        void actions
          .reveal("reminders", id)
          .then((current) => {
            if (current && !hasLink(current.links, other)) actions.save("reminders", withLinks(current, addLinks(current.links, { collection, id }, [other])));
          })
          .catch(() => undefined);
      };
    },
    [actions, collection, id, reminder]
  );

  return { related, exists, linkCount, link, unlink };
}
