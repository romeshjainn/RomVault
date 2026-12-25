"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Check, Undo2 } from "lucide-react";
import { confirmBalance, sameAmount } from "@/lib/balances";
import { byId } from "@/lib/selectors";
import { useVault } from "@/lib/vault-store";
import { CREDIT_LIMIT_MAX } from "@/lib/credit-cards";
import { useFinance } from "@/lib/finance/use-finance";
import { formatRelative, localDateIso, todayIso } from "@/lib/format";
import type { MoneyEntry } from "@/lib/money";
import { cn } from "@/lib/utils";
import { Amount } from "@/components/money/amount";
import { BalanceInput } from "@/components/money/balance-input";
import { EntryMeta } from "@/components/money/entry-meta";
import { useUpdateBalance } from "@/components/money/use-update-balance";

type QuickUpdateRowProps = { entry: MoneyEntry; show: boolean; onEnter: (input: HTMLInputElement) => void };

export function QuickUpdateRow({ entry, show, onEnter }: QuickUpdateRowProps) {
  const { setBalance, restore } = useUpdateBalance();
  const finance = useFinance();
  const { bankAccounts, holdings, creditCards, actions } = useVault();
  const pfUndos = useRef<(() => void)[]>([]);
  const [before, setBefore] = useState<MoneyEntry | undefined>();
  const changed = before !== undefined && !sameAmount(before.amount, entry.amount);
  const canUndo = changed && before.amount !== undefined;
  const metaId = `quick-${entry.id}-meta`;
  const isPf = entry.source.type === "holding" && entry.source.holding.kind === "pf";

  const staleSince = entry.amount !== undefined && entry.updatedOn && localDateIso(new Date(entry.updatedOn)) !== todayIso() ? entry.updatedOn : undefined;

  function confirmCurrent() {
    const { source } = entry;
    if (source.type === "bank") {
      const current = byId(bankAccounts, source.account.id);
      if (current) actions.save("bankAccounts", confirmBalance(current));
    } else if (source.type === "card") {
      const current = byId(creditCards, source.card.id);
      if (current) actions.save("creditCards", confirmBalance(current));
    } else {
      const current = byId(holdings, source.holding.id);
      if (current) actions.save("holdings", confirmBalance(current));
    }
  }

  async function adjustPf(balance: number) {
    const result = await finance.adjustPf({ holdingId: entry.id, balance, on: todayIso() });
    if (!result.ok) {
      toast.error(result.reason);
      return;
    }
    if (result.duplicate) return;
    pfUndos.current.push(result.undo);
    if (!changed) setBefore(entry);
  }

  function undo(from: MoneyEntry) {
    if (!isPf) return restore(from.source);
    for (const undoAdjustment of pfUndos.current.splice(0).reverse()) undoAdjustment();
  }

  return (
    <li className={cn("flex min-h-16 items-center gap-2 px-4 py-2 md:px-5", entry.source.type === "card" && "max-sm:flex-col max-sm:items-stretch")}>
      <div className="min-w-0 flex-1">
        <label htmlFor={`quick-${entry.id}`} className="line-clamp-3 text-sm font-medium wrap-break-word sm:line-clamp-1">
          {entry.title}
        </label>
        <div id={metaId} className="min-w-0">
          {canUndo ? (
            <button
              type="button"
              aria-label={`Undo ${entry.title}`}
              onClick={() => undo(before)}
              className="relative flex max-w-full items-center gap-1 rounded-sm text-xs text-muted-foreground outline-none after:absolute after:-inset-x-2 after:-inset-y-3.5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Check className="size-3.5 shrink-0 text-success" aria-hidden />
              <s className="truncate">
                <Amount value={before.amount} show={show} surplus={before.source.type === "card"} />
              </s>
              <Undo2 className="size-3.5 shrink-0" aria-hidden />
            </button>
          ) : changed ? (
            <span className="flex items-center gap-1 text-xs text-success">
              <Check className="size-3.5 shrink-0" aria-hidden />
              Saved
            </span>
          ) : entry.updatedOn ? (
            <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              <span className="truncate">Updated {formatRelative(entry.updatedOn)}</span>
              {staleSince && (
                <button
                  type="button"
                  aria-label={`${entry.title} is still correct`}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={confirmCurrent}
                  className="relative rounded-sm font-medium text-primary underline-offset-4 outline-none after:absolute after:-inset-x-2 after:-inset-y-3.5 hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Still correct
                </button>
              )}
            </span>
          ) : (
            <EntryMeta entry={entry} show={show} />
          )}
        </div>
      </div>
      <span role="status" className="sr-only">
        {changed && `${entry.title} saved`}
      </span>
      <BalanceInput
        id={`quick-${entry.id}`}
        label={`${entry.title} balance`}
        aria-describedby={metaId}
        value={entry.amount}
        max={entry.source.type === "card" ? CREDIT_LIMIT_MAX : undefined}
        show={show}
        spend={entry.source.type === "card" ? "add" : "subtract"}
        updatedOn={entry.updatedOn}
        enterKeyHint="next"
        onEnter={onEnter}
        onCommit={(amount, edit) => {
          if (isPf) return void adjustPf(amount);
          if (!changed) setBefore(entry);
          setBalance(entry, amount, edit);
        }}
        className={cn("shrink-0 sm:w-56", entry.source.type === "card" ? "w-full" : "w-40")}
      />
    </li>
  );
}
