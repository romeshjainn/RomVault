"use client";

import { useEffect, useRef, useState } from "react";
import { Eye } from "lucide-react";
import { BackCell } from "@/components/finance/back-cell";

type SecretBackCellProps = { label: string; value: string };

export function SecretBackCell({ label, value }: SecretBackCellProps) {
  const [shown, setShown] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (shown) ref.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [shown]);

  return (
    <div ref={ref} className="contents">
      {!value || shown ? (
        <BackCell label={label} value={value} />
      ) : (
        <button
          type="button"
          onClick={() => setShown(true)}
          className="flex min-h-11 min-w-0 items-center justify-between gap-1 rounded-lg bg-face-foreground/10 px-2 py-1 text-left outline-none transition-[background-color,scale] duration-150 hover:bg-face-foreground/16 focus-visible:ring-3 focus-visible:ring-face-foreground/60 active:scale-[0.97] motion-reduce:transition-none @[17rem]:px-2.5"
        >
          <span className="min-w-0">
            <span className="block text-xs">
              <span className="sr-only">Show </span>
              {label}
            </span>
            <span aria-hidden className="block truncate font-mono text-sm font-medium tracking-widest">
              ••••
            </span>
          </span>
          <Eye className="size-3.5 shrink-0 text-face-foreground/75" aria-hidden />
        </button>
      )}
    </div>
  );
}
