"use client";

import { CircleCheck, MoreHorizontal, Pencil, Trash2, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Debt } from "@/lib/types";
import { daysUntil, formatShortDate, localDateIso, todayIso } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Amount } from "@/components/money/amount";
import { debtProgress } from "@/lib/money";
import { useVault } from "@/lib/vault-store";

type DebtListProps = {
  debts: Debt[];
  show: boolean;
  onEdit: (debt: Debt) => void;
  onPay: (debt: Debt) => void;
  onSettle: (debt: Debt) => void;
  onDelete: (debt: Debt) => void;
  className?: string;
};

const itemClass = "min-h-11 md:min-h-8";

function dueText(dueDate: string) {
  const days = daysUntil(dueDate, todayIso());
  if (days < 0) return { text: `Overdue since ${formatShortDate(dueDate)}`, late: true };
  if (days === 0) return { text: "Due today", late: true };
  return { text: `Due ${formatShortDate(dueDate)}`, late: false };
}

export function DebtList({ debts, show, onEdit, onPay, onSettle, onDelete, className }: DebtListProps) {
  const { transactions } = useVault();
  return (
    <ul className={cn("divide-y", className)}>
      {debts.map((debt) => {
        const due = debt.dueDate ? dueText(debt.dueDate) : null;
        const receiving = debt.direction === "owed-to-me";
        const progress = debtProgress(debt, transactions);
        return (
          <li key={debt.id} className="flex min-h-14 items-center gap-1 pr-2 pl-4 md:pl-5">
            <button
              type="button"
              onClick={() => onEdit(debt)}
              aria-label={`Edit ${debt.counterparty}`}
              className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="min-w-0 flex-1">
                <span className="line-clamp-3 text-sm font-medium wrap-break-word sm:line-clamp-1">{debt.counterparty}</span>
                {(due || debt.note) && (
                  <span className={cn("block truncate text-xs text-muted-foreground", due?.late && "font-medium text-destructive")}>
                    {[due?.text, debt.note].filter(Boolean).join(" · ")}
                  </span>
                )}
                {progress && (
                  <span className="block text-xs text-muted-foreground">
                    <Amount value={debt.amount} show={show} /> left of <Amount value={progress.total} show={show} />
                    {debt.createdAt && ` · since ${formatShortDate(localDateIso(new Date(debt.createdAt)))}`}
                  </span>
                )}
                {progress && show && (
                  <svg viewBox="0 0 100 2" preserveAspectRatio="none" className="mt-1 block h-0.5 w-full" aria-hidden>
                    <rect width="100" height="2" className="fill-muted" />
                    <rect width={(progress.paid / progress.total) * 100} height="2" className="fill-primary" />
                  </svg>
                )}
              </span>
              <span className="shrink-0 text-right">
                <Amount value={debt.amount} show={show} className="block text-sm" />
                <span className="block text-xs text-muted-foreground">pending</span>
              </span>
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="size-11 shrink-0 text-muted-foreground md:size-9" aria-label={`Actions for ${debt.counterparty}`}>
                  <MoreHorizontal aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem className={itemClass} onSelect={() => onPay(debt)}>
                  <Wallet aria-hidden />
                  {receiving ? "Record money received" : "Record payment"}
                </DropdownMenuItem>
                <DropdownMenuItem className={itemClass} onSelect={() => onSettle(debt)}>
                  <CircleCheck aria-hidden />
                  Settle in full
                </DropdownMenuItem>
                <DropdownMenuItem className={itemClass} onSelect={() => onEdit(debt)}>
                  <Pencil aria-hidden />
                  Edit
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className={itemClass} variant="destructive" onSelect={() => onDelete(debt)}>
                  <Trash2 aria-hidden />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        );
      })}
    </ul>
  );
}
