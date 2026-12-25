"use client";

import { FlipHorizontal } from "lucide-react";
import { SelectableStrip, type SelectableStripProps } from "@/components/common/selectable-strip";

export type FlipReveal<R> = {
  revealed?: R & { id: string };
  toggle: (id: string) => void;
  hide: () => void;
  flipBack: (id: string) => void;
};

type FlipCardProps<T, R> = Omit<SelectableStripProps<T>, "renderItem" | "renderBack" | "onActivate"> & {
  reveal: FlipReveal<R>;
  renderFront: (item: T) => React.ReactNode;
  renderBack: (item: T, revealed: R & { id: string }, flipBack: () => void) => React.ReactNode;
};

export function FlipCard<T, R>({ reveal, renderFront, renderBack, onSelect, getId, getLabel, selectedId, ...props }: FlipCardProps<T, R>) {
  return (
    <SelectableStrip
      {...props}
      selectedId={selectedId}
      getId={getId}
      getLabel={(item) => {
        const id = getId(item);
        if (id !== selectedId) return getLabel(item);
        return `${getLabel(item)}, activate to ${reveal.revealed?.id === id ? "hide" : "show"} details`;
      }}
      onSelect={(id) => {
        reveal.hide();
        onSelect(id);
      }}
      onActivate={reveal.toggle}
      renderItem={(item) => (
        <span className="relative block">
          {renderFront(item)}
          {getId(item) === selectedId && reveal.revealed?.id !== selectedId && (
            <span aria-hidden className="pointer-events-none absolute top-2/5 right-4 flex items-center gap-1 rounded-full bg-face-foreground/15 px-2 py-0.5 text-xs font-medium text-face-foreground">
              <FlipHorizontal className="size-3.5" />
              Show details
            </span>
          )}
        </span>
      )}
      renderBack={(item) => {
        const id = getId(item);
        const revealed = reveal.revealed;
        return revealed && id === selectedId && id === revealed.id ? renderBack(item, revealed, () => reveal.flipBack(id)) : null;
      }}
    />
  );
}
