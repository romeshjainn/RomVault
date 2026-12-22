import Link from "next/link";
import { ChevronRight, HandCoins } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatShortDate } from "@/lib/format";
import { Amount } from "@/components/money/amount";
import { KindIcon } from "@/components/important-dates/kind-icon";
import { debtAction, type DebtStatus, type DueDebt } from "@/components/important-dates/debt-due";

type DebtDueRowProps = { debt: DueDebt; status: DebtStatus; show: boolean };

export function DebtDueRow({ debt, status, show }: DebtDueRowProps) {
  return (
    <li>
      <Link
        href="/money#money-owed"
        className="flex min-h-15 items-center gap-3 rounded-lg px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <KindIcon icon={HandCoins} tint="text-cat-bill" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{debtAction(debt)}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
            <Amount value={debt.amount} show={show} />
            <span aria-hidden>·</span>
            <time dateTime={debt.dueDate} className={cn("font-mono tabular-nums", status === "overdue" && "font-medium text-destructive")}>
              due {formatShortDate(debt.dueDate)}
            </time>
          </span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    </li>
  );
}
