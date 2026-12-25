"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Reminder } from "@/lib/types";
import { reminderDate, reminderStatuses, reminderToneClass, type ReminderStatus } from "@/lib/important-dates";
import type { CardBill } from "@/lib/card-bills";
import { CardBillRow } from "@/components/important-dates/card-bill-row";
import { ReminderRow } from "@/components/important-dates/reminder-row";
import { DebtDueRow } from "@/components/important-dates/debt-due-row";
import type { DueDebt } from "@/components/important-dates/debt-due";

type ReminderSectionProps = {
  status: ReminderStatus;
  id?: string;
  label?: string;
  note?: ReactNode;
  reminders: Reminder[];
  now: Date;
  forceOpen: boolean;
  onOpen: (reminder: Reminder) => void;
  onToggle: (reminder: Reminder) => void;
  onEdit: (reminder: Reminder) => void;
  onDelete: (reminder: Reminder) => void;
  debts?: DueDebt[];
  cardBills?: CardBill[];
  onMarkPaid: (bill: CardBill) => void;
  onAddBill: (bill: CardBill) => void;
  show?: boolean;
};

export function ReminderSection({ status, id = status, label = reminderStatuses[status], note, reminders, now, forceOpen, onOpen, onToggle, onEdit, onDelete, debts = [], cardBills = [], onMarkPaid, onAddBill, show = false }: ReminderSectionProps) {
  const [expanded, setExpanded] = useState(false);
  const count = reminders.length + (status === "completed" ? 0 : debts.length + cardBills.length);
  if (count === 0) return null;

  const rows: { date: string; node: ReactNode }[] = reminders.map((reminder) => ({
    date: reminderDate(reminder, now),
    node: (
      <ReminderRow
        key={reminder.id}
        reminder={reminder}
        status={status}
        now={now}
        onOpen={() => onOpen(reminder)}
        onToggle={() => onToggle(reminder)}
        onEdit={() => onEdit(reminder)}
        onDelete={() => onDelete(reminder)}
      />
    ),
  }));
  if (status !== "completed") {
    for (const bill of cardBills) rows.push({ date: bill.dueDate ?? "9999-12-31", node: <CardBillRow key={bill.key} bill={bill} show={show} onMarkPaid={onMarkPaid} onAddBill={onAddBill} /> });
    for (const debt of debts) rows.push({ date: debt.dueDate, node: <DebtDueRow key={debt.id} debt={debt} status={status} show={show} /> });
    rows.sort((a, b) => a.date.localeCompare(b.date));
  }

  const collapsible = status === "completed" && !forceOpen;
  const open = !collapsible || expanded;
  const headingId = `reminders-${id}`;
  const heading = (
    <>
      <span className={cn(status !== "upcoming" && reminderToneClass[status])}>{label}</span>
      <span className="font-mono text-xs font-normal text-muted-foreground tabular-nums">{count}</span>
    </>
  );

  return (
    <section aria-labelledby={headingId} className="space-y-2.5">
      <h3 id={headingId} className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10 bg-background py-1.5 text-sm font-semibold md:top-16">
        {collapsible ? (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setExpanded((value) => !value)}
            className="flex min-h-11 items-center gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-9"
          >
            {heading}
            <ChevronDown
              className={cn("size-4 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none", open && "rotate-180")}
              aria-hidden
            />
          </button>
        ) : (
          <span className="flex flex-wrap items-center gap-x-2">
            {heading}
            {note && <span className="ml-auto text-xs font-normal text-muted-foreground">{note}</span>}
          </span>
        )}
      </h3>
      {open && (
        <ul className={cn("list-in divide-y rounded-xl border bg-card shadow-card", status === "overdue" && "border-destructive/30")}>
          {rows.map((row) => row.node)}
        </ul>
      )}
    </section>
  );
}
