"use client";

import { cn } from "@/lib/utils";
import { STRIP_PANEL_ID, stripTabId } from "@/components/common/selectable-strip";

export type CardListRow = { leading: React.ReactNode; title: string; meta?: string; value?: React.ReactNode };

type CardListProps<T> = {
  items: T[];
  selectedId: string;
  onSelect: (id: string) => void;
  getId: (item: T) => string;
  getRow: (item: T) => CardListRow;
  label: string;
};

export function CardList<T>({ items, selectedId, onSelect, getId, getRow, label }: CardListProps<T>) {
  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const index = items.findIndex((item) => getId(item) === selectedId);
    const targets: Record<string, number> = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: items.length - 1 };
    if (!(event.key in targets)) return;
    event.preventDefault();
    const item = items[Math.min(items.length - 1, Math.max(0, targets[event.key]))];
    if (!item) return;
    onSelect(getId(item));
    document.getElementById(stripTabId(getId(item)))?.focus();
  }

  return (
    <div role="tablist" aria-label={label} aria-orientation="vertical" onKeyDown={handleKeyDown} className="divide-y overflow-hidden rounded-xl border bg-card shadow-card">
      {items.map((item) => {
        const id = getId(item);
        const selected = id === selectedId;
        const row = getRow(item);
        return (
          <button
            key={id}
            id={stripTabId(id)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={STRIP_PANEL_ID}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(id)}
            className={cn(
              "flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset md:px-5",
              selected && "bg-muted"
            )}
          >
            {row.leading}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{row.title}</span>
              {row.meta && <span className="block truncate text-xs text-muted-foreground">{row.meta}</span>}
            </span>
            {row.value && <span className="shrink-0 text-right text-xs">{row.value}</span>}
          </button>
        );
      })}
    </div>
  );
}
