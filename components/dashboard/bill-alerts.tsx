"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, CircleCheck, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { billUrgency, daysLeftLabel, type BillTone, type BillUrgency, type CardBill } from "@/lib/card-bills";
import { endingOf, formatDayMonth } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { BankMark } from "@/components/cards/bank-mark";
import { Amount } from "@/components/money/amount";
import { DashboardSection } from "@/components/dashboard/dashboard-section";

type BillAlertsProps = {
  bills: CardBill[];
  expected: CardBill[];
  show: boolean;
  onMarkPaid: (bill: CardBill) => void;
  onAddBill: (bill: CardBill) => void;
};

const URGENCY_RANK: Record<BillUrgency, number> = { overdue: 0, warning: 1, normal: 2 };
const NO_DATE = Number.MAX_SAFE_INTEGER;
const actionClass = "h-11 px-3 text-muted-foreground hover:bg-foreground/5 hover:text-foreground md:h-9";

const red = { card: "border-destructive/35 bg-destructive/10", pill: "bg-destructive text-background" };
const amber = { card: "border-warning/40 bg-warning/12", pill: "bg-warning text-background" };
const plain = { card: "bg-card", pill: "bg-muted text-foreground" };

const tone: Record<BillTone, { card: string; pill: string }> = {
  overdue: red,
  urgent: red,
  soon: amber,
  upcoming: plain,
  autopay: plain,
  expected: plain,
  paid: plain,
  idle: plain,
};

function sortAlerts(bills: CardBill[]) {
  return [...bills].sort(
    (a, b) => URGENCY_RANK[billUrgency(a)] - URGENCY_RANK[billUrgency(b)] || (a.daysLeft ?? NO_DATE) - (b.daysLeft ?? NO_DATE)
  );
}

export function BillAlerts({ bills, expected, show, onMarkPaid, onAddBill }: BillAlertsProps) {
  const sorted = [...sortAlerts(bills), ...expected];
  const overdue = sorted.filter((bill) => billUrgency(bill) === "overdue").length;
  const soon = sorted.filter((bill) => billUrgency(bill) === "warning").length;
  const list = useRef<HTMLUListElement>(null);
  const [position, setPosition] = useState(0);
  const current = Math.min(position, sorted.length - 1);
  const summary = [overdue > 0 && `${overdue} overdue`, soon > 0 && `${soon} due soon`].filter(Boolean).join(", ");

  const stepWidth = () => {
    const [first, second] = list.current?.children ?? [];
    if (!(first instanceof HTMLElement)) return 0;
    return second instanceof HTMLElement ? second.offsetLeft - first.offsetLeft : first.offsetWidth;
  };
  const scrollByCard = (direction: 1 | -1) => list.current?.scrollBy({ left: direction * stepWidth() });
  const trackPosition = () => {
    const width = stepWidth();
    if (width > 0 && list.current) setPosition(Math.round(list.current.scrollLeft / width));
  };

  return (
    <DashboardSection
      id="home-bills"
      title="Credit card bills"
      count={sorted.length}
      description={summary || undefined}
      className="scroll-mt-20"
    >
      <ul
        ref={list}
        onScroll={trackPosition}
        className="-my-1 flex snap-x snap-mandatory gap-2.5 overflow-x-auto overscroll-x-contain scroll-smooth py-1 [scrollbar-width:none] motion-reduce:scroll-auto"
      >
        {sorted.map((bill) => {
          const { card, dueDate } = bill;
          const waiting = bill.tone === "expected";
          const colors = tone[bill.tone];
          return (
            <li
              key={bill.key}
              className={cn("flex w-[85%] shrink-0 snap-start flex-col overflow-hidden rounded-xl border shadow-card md:w-[45%]", colors.card)}
            >
              <Link
                href={`/credit-cards?id=${card.id}`}
                aria-label={`${card.nickname}, ${waiting ? bill.label : daysLeftLabel(bill)}`}
                className="flex flex-1 flex-col gap-2.5 rounded-t-xl px-4 pt-3 pb-2 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              >
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className="truncate text-sm font-bold tracking-tight">{card.bankName}</span>
                  <span className="truncate text-xs text-muted-foreground">{card.nickname}</span>
                  <span className="ml-auto shrink-0 font-mono text-sm font-semibold tabular-nums">{endingOf(card.number, "••")}</span>
                </span>
                <span className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
                  <span className="flex max-w-full shrink-0 items-center gap-3">
                    <BankMark bank={card.bank} bankName={card.bankName} size="md" />
                    <span className="flex min-w-0 flex-col">
                      {bill.amount !== undefined ? (
                        <Amount value={bill.amount} show={show} className="font-sans text-xl leading-tight font-bold tracking-tight" />
                      ) : (
                        <span className="text-sm leading-tight font-semibold whitespace-nowrap text-muted-foreground">{waiting ? bill.label : "Amount not added"}</span>
                      )}
                      <span className="text-xs whitespace-nowrap text-muted-foreground">
                        {waiting ? bill.detail : dueDate ? `Due ${formatDayMonth(dueDate)}` : "Due date not added"}
                        {card.autopay && ", autopay on"}
                      </span>
                    </span>
                  </span>
                  {!waiting && (
                    <span className={cn("shrink-0 rounded-lg px-2.5 py-1 text-sm font-bold whitespace-nowrap", colors.pill)}>
                      {daysLeftLabel(bill)}
                    </span>
                  )}
                </span>
              </Link>
              <div className="flex justify-end px-2 pb-2">
                {bill.statement ? (
                  <Button variant="ghost" className={actionClass} aria-label={`Mark ${card.nickname} as paid`} onClick={() => onMarkPaid(bill)}>
                    <CircleCheck aria-hidden />
                    Mark paid
                  </Button>
                ) : (
                  <Button variant="ghost" className={actionClass} aria-label={`Add bill for ${card.nickname}`} onClick={() => onAddBill(bill)}>
                    <Plus aria-hidden />
                    Add bill
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {sorted.length > 1 && (
        <div className="mt-2 flex items-center justify-center gap-3 md:justify-end">
          <p className="text-xs text-muted-foreground md:hidden">
            <span className="font-mono tabular-nums">{current + 1}</span> of <span className="font-mono tabular-nums">{sorted.length}</span>
          </p>
          <Button variant="outline" size="icon" className="hidden size-11 md:inline-flex lg:size-8" aria-label="Previous bill" onClick={() => scrollByCard(-1)}>
            <ChevronLeft aria-hidden />
          </Button>
          <Button variant="outline" size="icon" className="hidden size-11 md:inline-flex lg:size-8" aria-label="Next bill" onClick={() => scrollByCard(1)}>
            <ChevronRight aria-hidden />
          </Button>
        </div>
      )}
    </DashboardSection>
  );
}
