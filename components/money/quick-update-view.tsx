"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowLeftRight, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { getMoneySummary, getMoveSources, newCashEntry } from "@/lib/money";
import { useVault } from "@/lib/vault-store";
import { Button } from "@/components/ui/button";
import { Amount } from "@/components/money/amount";
import { QuickUpdateRow } from "@/components/money/quick-update-row";
import { useMoneyEditor } from "@/components/money/use-money-editor";
import { useShowAmounts } from "@/components/money/use-show-amounts";
import { AmountsToggle } from "@/components/money/amounts-toggle";

export function QuickUpdateView() {
  const state = useVault();
  const [show] = useShowAmounts();
  const editor = useMoneyEditor();
  const list = useRef<HTMLDivElement>(null);
  const summary = getMoneySummary(state);
  const [stamps, setStamps] = useState<Record<string, string>>({});
  const unseen = summary.categories.flatMap((category) => category.entries).filter((entry) => !(entry.id in stamps));
  if (unseen.length > 0) setStamps({ ...stamps, ...Object.fromEntries(unseen.map((entry) => [entry.id, entry.updatedOn ?? ""])) });
  const groups = summary.categories
    .map((category) => ({ ...category, entries: [...category.entries].sort((a, b) => (stamps[a.id] ?? "").localeCompare(stamps[b.id] ?? "")) }))
    .map((category) => (category.id === "cash" && category.entries.length === 0 ? { ...category, entries: [newCashEntry()] } : category))
    .filter((category) => category.entries.length > 0);

  function focusNext(input: HTMLInputElement) {
    const inputs = [...(list.current?.querySelectorAll<HTMLInputElement>("[data-balance-input]") ?? [])];
    const next = inputs[inputs.indexOf(input) + 1];
    if (next) next.focus();
    else input.blur();
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-start gap-1">
        <Button variant="ghost" size="icon" className="-ml-2 size-11 shrink-0 md:size-9" asChild>
          <Link href="/money" replace aria-label="Back to money">
            <ArrowLeft aria-hidden />
          </Link>
        </Button>
        <div className="min-w-0 flex-1 pt-2 md:pt-1">
          <h2 className="text-base font-semibold tracking-tight md:text-lg">Quick update</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">Type the latest amounts. Each one saves as you move on.</p>
        </div>
        <AmountsToggle className="-mr-2" />
      </div>

      <div ref={list} className="space-y-3">
        {groups.map(({ id, label, icon: Icon, tint, entries, total }) => (
          <section key={id} aria-labelledby={`quick-section-${id}`} className="overflow-hidden rounded-xl border bg-card shadow-card">
            <div className="flex min-h-12 items-center gap-3 border-b bg-subtle px-4 md:px-5">
              <Icon className={cn("size-4 shrink-0", tint)} aria-hidden />
              <h3 id={`quick-section-${id}`} className="min-w-0 flex-1 truncate text-sm font-semibold tracking-tight">
                {label}
              </h3>
              <Amount value={total} show={show} className="shrink-0 text-sm text-muted-foreground" />
            </div>
            <ul className="divide-y">
              {entries.map((entry) => (
                <QuickUpdateRow key={entry.id} entry={entry} show={show} onEnter={focusNext} />
              ))}
            </ul>
          </section>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="h-11 px-3 md:h-9" onClick={() => editor.add()}>
          <Plus aria-hidden />
          Add
        </Button>
        {getMoveSources(state).length > 0 && (
          <Button variant="outline" className="h-11 px-3 md:h-9" onClick={editor.move}>
            <ArrowLeftRight aria-hidden />
            Move money
          </Button>
        )}
      </div>

      <div className="sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-10 flex items-center gap-3 rounded-xl border bg-popover px-4 py-3 shadow-card md:bottom-4 md:px-5">
        <section aria-label="Total money" className="min-w-0 flex-1">
          <p className="truncate text-lg font-semibold tracking-tight">
            <Amount value={summary.hasDues ? summary.net : summary.total} show={show} />
          </p>
          <p className="text-xs sm:truncate text-muted-foreground">
            {summary.hasDues ? (
              <>
                Left after dues · <Amount value={summary.total} show={show} /> total money
              </>
            ) : (
              "Total money"
            )}
          </p>
        </section>
        <Button className="h-11 shrink-0 px-5 md:h-9" asChild>
          <Link href="/money">Done</Link>
        </Button>
      </div>

      {editor.overlays}
    </div>
  );
}
