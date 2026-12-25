"use client";

import { Banknote, Check, Pencil, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Amount } from "@/components/money/amount";
import type { UpcomingSalary } from "@/components/important-dates/salary-received-sheet";

type SalarySectionProps = {
  salary: UpcomingSalary | null;
  configured: boolean;
  show: boolean;
  onSetup: () => void;
  onEdit: () => void;
  onReceive: () => void;
  onSkip: () => void;
};

export function SalarySection({ salary, configured, show, onSetup, onEdit, onReceive, onSkip }: SalarySectionProps) {
  if (!salary) {
    return (
      <section aria-labelledby="salary-heading" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 shadow-card">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-current/10 text-cat-bank">
            <Banknote className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <h3 id="salary-heading" className="text-sm font-semibold">
              Salary
            </h3>
            <p className="text-xs text-muted-foreground">{configured ? "Check the bank account linked to your salary." : "Get a reminder and record it in one tap."}</p>
          </div>
        </div>
        <Button variant="outline" className="h-11 px-3 md:h-9" onClick={configured ? onEdit : onSetup}>
          {configured ? <Pencil aria-hidden /> : <Plus aria-hidden />}
          {configured ? "Edit salary" : "Set up salary"}
        </Button>
      </section>
    );
  }

  const { config, account, dueOn, daysLeft } = salary;
  const late = daysLeft <= 0;
  const when = daysLeft < 0 ? `Expected ${formatDate(dueOn)}, overdue` : daysLeft === 0 ? "Expected today" : `Expected ${formatDate(dueOn)}`;

  return (
    <section aria-labelledby="salary-heading" className={cn("rounded-xl border bg-card p-4 shadow-card", late && "border-warning/40")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id="salary-heading" className="text-xs font-medium text-muted-foreground">
            Salary
          </h3>
          <p className="mt-1 text-xl font-semibold tracking-tight">
            <Amount value={config.amount} show={show} />
          </p>
          <p className={cn("mt-0.5 text-sm text-muted-foreground", late && "font-medium text-warning")}>{when}</p>
          {account && <p className="truncate text-xs text-muted-foreground">To {account.nickname || account.bankName}</p>}
        </div>
        <Button variant="ghost" size="icon" className="-mt-1 -mr-2 size-11 text-muted-foreground md:size-9" aria-label="Edit salary" onClick={onEdit}>
          <Pencil aria-hidden />
        </Button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button className="h-11 max-sm:flex-1 md:h-9" onClick={onReceive}>
          <Check aria-hidden />
          Mark as received
        </Button>
        <Button variant="ghost" className="h-11 text-muted-foreground max-sm:flex-1 md:h-9" onClick={onSkip}>
          Skip this month
        </Button>
      </div>
    </section>
  );
}
