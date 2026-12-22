import Link from "next/link";
import { Check, CreditCard, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { billToneClass, daysLeftLabel, type CardBill } from "@/lib/card-bills";
import { endingOf, formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Amount } from "@/components/money/amount";
import { KindIcon } from "@/components/important-dates/kind-icon";

type CardBillRowProps = {
  bill: CardBill;
  show: boolean;
  onMarkPaid: (bill: CardBill) => void;
  onAddBill: (bill: CardBill) => void;
};

export function CardBillRow({ bill, show, onMarkPaid, onAddBill }: CardBillRowProps) {
  const { card, dueDate } = bill;
  const name = card.nickname || card.bankName;
  const left = <span className={cn("shrink-0 font-medium", billToneClass[bill.tone])}>{daysLeftLabel(bill)}</span>;

  return (
    <li className="flex items-center pr-1">
      <Link
        href={`/credit-cards?id=${encodeURIComponent(card.id)}`}
        className="flex min-h-15 min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <KindIcon icon={CreditCard} tint="text-cat-card" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">
            {name} <span className="font-mono text-xs font-normal text-muted-foreground tabular-nums">{endingOf(card.number, "••")}</span>
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
            <span className="flex md:hidden">{left}</span>
            {dueDate && (
              <time dateTime={dueDate} className="font-mono tabular-nums">
                {formatDate(dueDate)}
              </time>
            )}
            {bill.amount === undefined ? <span>Amount not added</span> : <Amount value={bill.amount} show={show} />}
            {card.autopay && <span>Autopay on</span>}
          </span>
        </span>
        <span className="flex text-xs max-md:hidden">{left}</span>
      </Link>
      {bill.statement ? (
        <button
          type="button"
          aria-label={`Mark ${name} as paid`}
          onClick={() => onMarkPaid(bill)}
          className="group/check flex size-11 shrink-0 items-center justify-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex size-5 items-center justify-center rounded-full border border-muted-foreground/50 text-transparent transition-colors duration-150 group-hover/check:border-success group-hover/check:text-success">
            <Check className="size-3" strokeWidth={3} aria-hidden />
          </span>
        </button>
      ) : (
        <Button variant="ghost" size="icon" className="size-11 shrink-0 text-muted-foreground" aria-label={`Add bill for ${name}`} onClick={() => onAddBill(bill)}>
          <Plus aria-hidden />
        </Button>
      )}
    </li>
  );
}
