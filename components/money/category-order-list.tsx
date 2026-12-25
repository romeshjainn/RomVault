"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, GripVertical, RotateCcw } from "lucide-react";
import type { MoneyCategoryId } from "@/lib/types";
import { moveMoneyCategory } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Amount } from "@/components/money/amount";
import { CategoryTag, type CategoryTagType } from "@/components/money/category-tag";

export const CATEGORY_META: Record<MoneyCategoryId, { label: string; tag: CategoryTagType }> = {
  "bank-accounts": { label: "Bank accounts", tag: "asset" },
  "credit-cards": { label: "Credit cards", tag: "liability" },
  "debit-cards": { label: "Debit cards", tag: "info" },
  wallets: { label: "Wallets", tag: "asset" },
  "pf-investments": { label: "PF & investments", tag: "asset" },
  "money-owed": { label: "Money owed", tag: "liability" },
};

type CategoryOrderListProps = {
  order: MoneyCategoryId[];
  totals: Record<MoneyCategoryId, { total: number | null; count: number }>;
  show: boolean;
  isDefault: boolean;
  onChange: (order: MoneyCategoryId[]) => void;
  onRestore: () => void;
  onDone: () => void;
};

export function CategoryOrderList({ order, totals, show, isDefault, onChange, onRestore, onDone }: CategoryOrderListProps) {
  const [draft, setDraft] = useState<MoneyCategoryId[] | null>(null);
  const [dragging, setDragging] = useState<MoneyCategoryId | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const list = useRef<HTMLOListElement>(null);
  const items = useRef(new Map<MoneyCategoryId, HTMLLIElement>());
  const current = draft ?? order;

  function announce(id: MoneyCategoryId, next: MoneyCategoryId[]) {
    setAnnouncement(`${CATEGORY_META[id].label} moved to position ${next.indexOf(id) + 1} of ${next.length}`);
  }

  function step(id: MoneyCategoryId, delta: number) {
    const next = moveMoneyCategory(current, id, current.indexOf(id) + delta);
    onChange(next);
    announce(id, next);
  }

  function targetIndex(y: number) {
    return current.findIndex((id) => {
      const rect = items.current.get(id)?.getBoundingClientRect();
      return rect !== undefined && y >= rect.top && y < rect.bottom;
    });
  }

  function onPointerDown(event: React.PointerEvent<HTMLElement>, id: MoneyCategoryId) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    list.current?.setPointerCapture(event.pointerId);
    setDragging(id);
    setDraft(order);
  }

  function onPointerMove(event: React.PointerEvent<HTMLElement>) {
    if (!dragging || !draft) return;
    const to = targetIndex(event.clientY);
    if (to === -1 || to === draft.indexOf(dragging)) return;
    setDraft(moveMoneyCategory(draft, dragging, to));
  }

  function endDrag(commit: boolean) {
    if (!dragging) return;
    if (commit && draft && draft.some((item, index) => item !== order[index])) {
      onChange(draft);
      announce(dragging, draft);
    }
    setDragging(null);
    setDraft(null);
  }

  return (
    <section aria-labelledby="order-heading" className="rounded-xl border bg-card shadow-card">
      <div className="flex flex-wrap items-center gap-2 px-4 py-3 md:px-5">
        <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
          <h2 id="order-heading" className="text-sm font-semibold tracking-tight">
            Reorder sections
          </h2>
          <p className="text-xs text-muted-foreground">Drag the handle, or use the arrows.</p>
        </div>
        <Button variant="outline" className="h-11 gap-1.5 px-3 md:h-9" disabled={isDefault} onClick={onRestore}>
          <RotateCcw aria-hidden />
          Restore default order
        </Button>
        <Button className="h-11 px-4 md:h-9" onClick={onDone}>
          Done
        </Button>
      </div>
      <ol ref={list} className="divide-y border-t" onPointerMove={onPointerMove} onPointerUp={() => endDrag(true)} onPointerCancel={() => endDrag(false)}>
        {current.map((id, index) => {
          const meta = CATEGORY_META[id];
          const { total, count } = totals[id];
          return (
            <li
              key={id}
              ref={(node) => {
                if (node) items.current.set(id, node);
                else items.current.delete(id);
              }}
              data-dragging={dragging === id || undefined}
              className="flex min-h-14 items-center gap-1 pr-2 pl-1 transition-colors duration-150 data-[dragging]:bg-accent"
            >
              <span
                aria-hidden
                onPointerDown={(event) => onPointerDown(event, id)}
                className="flex size-11 shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground select-none active:cursor-grabbing"
              >
                <GripVertical className="size-5" />
              </span>
              <span className="min-w-0 flex-1 py-2">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="truncate text-sm font-medium">{meta.label}</span>
                  <CategoryTag type={meta.tag} />
                </span>
                <span className="block text-xs text-muted-foreground">
                  {count === 0 ? "Nothing added" : `${count} ${count === 1 ? "item" : "items"}`}
                  {total !== null && count > 0 && (
                    <>
                      {" · "}
                      <Amount value={total} show={show} />
                    </>
                  )}
                </span>
              </span>
              <Button variant="ghost" size="icon" className="size-11 text-muted-foreground md:size-9" aria-label={`Move ${meta.label} up`} disabled={index === 0} onClick={() => step(id, -1)}>
                <ArrowUp aria-hidden />
              </Button>
              <Button variant="ghost" size="icon" className="size-11 text-muted-foreground md:size-9" aria-label={`Move ${meta.label} down`} disabled={index === current.length - 1} onClick={() => step(id, 1)}>
                <ArrowDown aria-hidden />
              </Button>
            </li>
          );
        })}
      </ol>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </section>
  );
}
