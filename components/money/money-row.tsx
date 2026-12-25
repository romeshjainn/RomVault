"use client";

import { useState } from "react";
import Link from "next/link";
import { ExternalLink, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { CREDIT_LIMIT_MAX } from "@/lib/credit-cards";
import { formatRelative } from "@/lib/format";
import type { MoneyEntry } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Amount } from "@/components/money/amount";
import { BalanceInput } from "@/components/money/balance-input";
import { EntryMeta } from "@/components/money/entry-meta";
import { useUpdateBalance } from "@/components/money/use-update-balance";

type MoneyRowProps = {
  entry: MoneyEntry;
  show: boolean;
  onEdit?: (entry: MoneyEntry) => void;
  onDelete?: (entry: MoneyEntry) => void;
  onOpen?: (entry: MoneyEntry) => void;
};

const menuItemClass = "min-h-11 md:min-h-8";

export function MoneyRow({ entry, show, onEdit, onDelete, onOpen }: MoneyRowProps) {
  const { updateBalance } = useUpdateBalance();
  const [editing, setEditing] = useState(false);
  const { source } = entry;

  if (editing)
    return (
      <li className="flex min-h-14 items-center gap-2 py-1.5 pr-2 pl-4 md:pl-5">
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{entry.title}</span>
        <BalanceInput
          id={`balance-${entry.id}`}
          label={`${entry.title} balance`}
          value={entry.amount}
          max={source.type === "card" ? CREDIT_LIMIT_MAX : undefined}
          show
          spend={source.type === "card" ? "add" : "subtract"}
          saveLabel={`Save ${entry.title}`}
          updatedOn={entry.updatedOn}
          autoFocus
          onCommit={(amount, edit) => updateBalance(entry, amount, edit)}
          onClose={() => setEditing(false)}
          className="w-52 shrink-0 sm:w-60"
        />
      </li>
    );

  return (
    <li className="flex items-center gap-1 pr-2">
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2.5 pl-4 text-left outline-none transition-colors duration-150 hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset md:pl-5"
      >
        <span className="sr-only">Update</span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-3 text-sm font-medium wrap-break-word sm:line-clamp-1">{entry.title}</span>
          <EntryMeta entry={entry} show={show} />
        </span>
        <span className="shrink-0 text-right">
          <Amount value={entry.amount} show={show} surplus={source.type === "card"} className="block text-sm max-sm:[&>span]:block max-sm:[&>span]:text-xs" />
          {entry.updatedOn && <span className="block text-xs text-muted-foreground">{formatRelative(entry.updatedOn)}</span>}
        </span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-11 shrink-0 text-muted-foreground md:size-9" aria-label={`Actions for ${entry.title}`}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          {source.type === "holding" ? (
            <>
              <DropdownMenuItem className={menuItemClass} onSelect={() => onEdit?.(entry)}>
                <Pencil aria-hidden />
                Edit
              </DropdownMenuItem>
              <DropdownMenuItem className={menuItemClass} variant="destructive" onSelect={() => onDelete?.(entry)}>
                <Trash2 aria-hidden />
                Delete
              </DropdownMenuItem>
            </>
          ) : onOpen ? (
            <DropdownMenuItem className={menuItemClass} onSelect={() => onOpen(entry)}>
              <ExternalLink aria-hidden />
              {source.type === "bank" ? "Open account" : "Open card"}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem className={menuItemClass} asChild>
              <Link href={source.type === "bank" ? `/bank-accounts?id=${entry.id}` : `/credit-cards?id=${entry.id}`}>
                <ExternalLink aria-hidden />
                {source.type === "bank" ? "Open account" : "Open card"}
              </Link>
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
