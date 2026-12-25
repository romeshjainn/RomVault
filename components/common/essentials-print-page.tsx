"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { formatDate, todayIso } from "@/lib/format";
import { essentialText, type EssentialGroup } from "@/components/common/essentials";

const PRINT_ONLY_BODY = "print:[&>*:not([data-essentials-print])]:hidden";

type EssentialsPrintPageProps = { groups: EssentialGroup[]; full: ReadonlySet<string> };

export function EssentialsPrintPage({ groups, full }: EssentialsPrintPageProps) {
  useEffect(() => {
    document.body.classList.add(PRINT_ONLY_BODY);
    return () => document.body.classList.remove(PRINT_ONLY_BODY);
  }, []);

  return createPortal(
    <div data-essentials-print aria-hidden className="hidden bg-white p-10 text-black print:block">
      <p className="text-2xl font-semibold tracking-tight">Essentials</p>
      <p className="mt-1 text-sm">Printed {formatDate(todayIso())}</p>
      {groups.map((group) => (
        <div key={group.title} className="mt-6 break-inside-avoid">
          <p className="text-base font-semibold">{group.title}</p>
          <dl className="mt-1 divide-y">
            {group.fields.map((field) => (
              <div key={field.id} className="flex justify-between gap-6 py-1.5 text-sm">
                <dt>{field.label}</dt>
                <dd className="text-right font-medium wrap-anywhere">{essentialText(field, full.has(field.id))}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>,
    document.body
  );
}
