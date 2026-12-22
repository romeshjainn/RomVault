"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/lib/use-media-query";
import { Button } from "@/components/ui/button";

export type SelectableStripProps<T> = {
  items: T[];
  selectedId: string;
  onSelect: (id: string) => void;
  getId: (item: T) => string;
  getLabel: (item: T) => string;
  renderItem: (item: T) => React.ReactNode;
  renderCaption?: (item: T, selected: boolean) => React.ReactNode;
  renderBack?: (item: T) => React.ReactNode;
  onActivate?: (id: string) => void;
  label: string;
  noun: string;
};

export const stripTabId = (id: string) => `strip-tab-${id}`;
export const STRIP_PANEL_ID = "strip-panel";

const SETTLE_MS = 150;
const DRAG_THRESHOLD = 6;
const FLING_SHARE = 0.3;

const slotOf = (tab: HTMLElement) => tab.parentElement ?? tab;

function restingLeft(scroller: HTMLElement, tab: HTMLElement) {
  const first = scroller.querySelector<HTMLElement>("[role=tab]");
  return slotOf(tab).offsetLeft - (first ? slotOf(first).offsetLeft : 0);
}

function nearestId(scroller: HTMLElement, left = scroller.scrollLeft) {
  let best: string | undefined;
  let bestDistance = Infinity;
  for (const tab of scroller.querySelectorAll<HTMLElement>("[role=tab]")) {
    const distance = Math.abs(restingLeft(scroller, tab) - left);
    if (distance < bestDistance) {
      best = tab.dataset.id;
      bestDistance = distance;
    }
  }
  return best;
}

export function SelectableStrip<T>({
  items,
  selectedId,
  onSelect,
  getId,
  getLabel,
  renderItem,
  renderCaption,
  renderBack,
  onActivate,
  label,
  noun,
}: SelectableStripProps<T>) {
  const scroller = useRef<HTMLDivElement>(null);
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const frame = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const target = useRef<string | null>(null);
  const userScrolling = useRef(false);
  const positioned = useRef(false);
  const drag = useRef<{ x: number; left: number; moved: boolean; direction: number } | null>(null);
  const index = Math.max(0, items.findIndex((item) => getId(item) === selectedId));

  function selectNearest() {
    const id = scroller.current && nearestId(scroller.current);
    if (id && id !== latest.current.selectedId) latest.current.onSelect(id);
  }

  function settle() {
    if (drag.current?.moved) return;
    if (userScrolling.current) selectNearest();
    target.current = null;
    userScrolling.current = false;
    scroller.current?.removeAttribute("data-dragging");
  }

  function scheduleSettle() {
    clearTimeout(timer.current);
    timer.current = setTimeout(settle, SETTLE_MS);
  }

  function scrollToId(id: string, animate: boolean) {
    const container = scroller.current;
    const tab = document.getElementById(stripTabId(id));
    if (!container || !tab) return;
    target.current = id;
    userScrolling.current = false;
    cancelAnimationFrame(frame.current);
    const left = restingLeft(container, tab);
    if (animate) container.scrollTo({ left, behavior: "smooth" });
    else container.scrollLeft = left;
    scheduleSettle();
  }

  function goTo(id: string) {
    scrollToId(id, !reduceMotion);
    onSelect(id);
  }

  function goToIndex(next: number) {
    const item = items[Math.min(items.length - 1, Math.max(0, next))];
    if (!item) return;
    const id = getId(item);
    if (id !== selectedId) goTo(id);
    return id;
  }

  const latest = useRef({ selectedId, onSelect, scrollToId });
  useLayoutEffect(() => {
    latest.current = { selectedId, onSelect, scrollToId };
  });

  useLayoutEffect(() => {
    if (userScrolling.current || drag.current?.moved || target.current === selectedId) return;
    latest.current.scrollToId(selectedId, positioned.current && !reduceMotion);
    positioned.current = true;
  }, [selectedId, items.length, reduceMotion]);

  useEffect(() => {
    const container = scroller.current;
    if (!container) return;
    let width = container.clientWidth;
    const observer = new ResizeObserver(() => {
      if (container.clientWidth === width) return;
      width = container.clientWidth;
      latest.current.scrollToId(latest.current.selectedId, false);
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      clearTimeout(timer.current);
    },
    []
  );

  function handleScroll() {
    scheduleSettle();
    if (target.current !== null) return;
    userScrolling.current = true;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(selectNearest);
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse") {
      target.current = null;
      return;
    }
    if (event.button !== 0) return;
    drag.current = { x: event.clientX, left: event.currentTarget.scrollLeft, moved: false, direction: 0 };
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const state = drag.current;
    if (!state) return;
    const delta = state.x - event.clientX;
    if (!state.moved) {
      if (Math.abs(delta) < DRAG_THRESHOLD) return;
      state.moved = true;
      target.current = null;
      event.currentTarget.setPointerCapture(event.pointerId);
      event.currentTarget.setAttribute("data-dragging", "");
    }
    state.direction = Math.sign(delta);
    event.currentTarget.scrollLeft = state.left + delta;
  }

  function handlePointerEnd(event: React.PointerEvent<HTMLDivElement>) {
    const state = drag.current;
    drag.current = null;
    if (!state?.moved) return;
    const container = event.currentTarget;
    const cardWidth = container.querySelector<HTMLElement>("[role=tab]")?.offsetWidth ?? 0;
    const id = nearestId(container, container.scrollLeft + state.direction * cardWidth * FLING_SHARE);
    if (!id) return;
    if (id === selectedId) scrollToId(id, !reduceMotion);
    else goTo(id);
  }

  function handlePointerLeave() {
    if (!drag.current?.moved) drag.current = null;
  }

  function handleWheel(event: React.WheelEvent<HTMLDivElement>) {
    if (event.deltaX !== 0 || event.shiftKey) target.current = null;
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const targets: Record<string, number> = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: items.length - 1,
    };
    if (!(event.key in targets)) return;
    event.preventDefault();
    const id = goToIndex(targets[event.key]);
    if (id) document.getElementById(stripTabId(id))?.focus({ preventScroll: true });
  }

  return (
    <div className="space-y-2">
      <div className="-mx-4 md:mx-0">
        <div
          ref={scroller}
          role="tablist"
          aria-label={label}
          onScroll={handleScroll}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onPointerLeave={handlePointerLeave}
          onKeyDown={handleKeyDown}
          className="relative flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-[calc(50%-var(--strip-item)/2)] py-2 md:pr-[calc(100%-var(--strip-item)-0.25rem)] md:pl-1 md:scroll-pl-1 [--strip-item:min(20rem,78vw)] [scrollbar-width:none] data-dragging:snap-none"
        >
          {items.map((item) => {
            const id = getId(item);
            const selected = id === selectedId;
            const back = renderBack?.(item);
            return (
              <div key={id} className="relative w-(--strip-item) shrink-0 snap-center perspective-distant md:snap-start">
                <button
                  id={stripTabId(id)}
                  data-id={id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={STRIP_PANEL_ID}
                  aria-label={getLabel(item)}
                  aria-expanded={selected && onActivate ? back != null : undefined}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => (selected && onActivate ? onActivate(id) : goTo(id))}
                  className="group block w-full text-left outline-none perspective-distant"
                >
                  <span
                    aria-hidden={back != null || undefined}
                    className={cn(
                      "block rounded-2xl outline-offset-2 transition-[opacity,scale,transform] duration-200 ease-out-quart rotate-y-0 backface-hidden group-focus-visible:ring-4 group-focus-visible:ring-ring/50 motion-reduce:transition-none",
                      selected ? "outline-2 outline-primary" : "scale-95 opacity-80 group-hover:opacity-95",
                      back != null && "rotate-y-180"
                    )}
                  >
                    {renderItem(item)}
                  </span>
                  {renderCaption?.(item, selected)}
                </button>
                {back != null && (
                  <div className="absolute inset-x-0 top-0 rounded-2xl outline-2 outline-offset-2 outline-primary transition-transform duration-200 ease-out-quart rotate-y-0 backface-hidden starting:-rotate-y-180 motion-reduce:transition-none">
                    {back}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {items.length > 1 && (
        <div className="flex min-h-8 items-center justify-center gap-3 md:justify-start">
          <Button
            variant="outline"
            size="icon"
            className="hidden size-8 md:inline-flex"
            aria-label={`Previous ${noun.toLowerCase()}`}
            disabled={index === 0}
            onClick={() => goToIndex(index - 1)}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <span aria-hidden className="flex items-center gap-1.5">
            {items.map((item) => (
              <span
                key={getId(item)}
                className={cn(
                  "h-1.5 rounded-full transition-[width,background-color] duration-200 ease-out-quart",
                  getId(item) === selectedId ? "w-5 bg-primary" : "w-1.5 bg-muted-foreground/35"
                )}
              />
            ))}
          </span>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            <span className="sr-only">{noun} </span>
            <span className="font-mono tabular-nums">{index + 1}</span> of <span className="font-mono tabular-nums">{items.length}</span>
          </p>
          <Button
            variant="outline"
            size="icon"
            className="hidden size-8 md:inline-flex"
            aria-label={`Next ${noun.toLowerCase()}`}
            disabled={index === items.length - 1}
            onClick={() => goToIndex(index + 1)}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
      )}
    </div>
  );
}
