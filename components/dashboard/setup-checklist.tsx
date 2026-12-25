"use client";

import Link from "next/link";
import { ChevronRight, Circle, CircleCheck, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { totalItems } from "@/lib/selectors";
import { useVault } from "@/lib/vault-store";
import { Button } from "@/components/ui/button";
import { DashboardSection } from "@/components/dashboard/dashboard-section";

const SETUP_MAX_ITEMS = 5;

export function SetupChecklist({ counts, className }: { counts: Record<string, number>; className?: string }) {
  const state = useVault();
  const { lastBackupAt, setupDismissed } = state.preferences;
  const steps = [
    { label: "Add an ID document", href: "/documents?new=1", done: counts["/documents"] > 0 },
    { label: "Add a bank account", href: "/bank-accounts?new=1", done: counts["/bank-accounts"] > 0 },
    { label: "Set up salary", href: "/notes/dates", done: state.reminders.some((reminder) => reminder.salary) },
    { label: "Save a password", href: "/passwords?new=1", done: counts["/passwords"] > 0 },
    { label: "Download your first backup", href: "/settings/data", done: Boolean(lastBackupAt) },
  ];
  const done = steps.filter((step) => step.done).length;

  if (setupDismissed || totalItems(state) >= SETUP_MAX_ITEMS || done === steps.length) return null;

  return (
    <DashboardSection
      title="Set up your vault"
      description={`${done} of ${steps.length} done`}
      className={className}
      action={
        <Button
          variant="ghost"
          size="icon"
          className="size-11 text-muted-foreground md:size-8"
          aria-label="Dismiss setup checklist"
          onClick={() => state.actions.setPreference("setupDismissed", true)}
        >
          <X className="size-4" aria-hidden />
        </Button>
      }
    >
      <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-card">
        {steps.map((step) => {
          const Icon = step.done ? CircleCheck : Circle;
          return (
            <li key={step.href}>
              <Link
                href={step.href}
                className="flex min-h-12 items-center gap-3 px-3 py-2 text-sm outline-none transition-colors duration-150 hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              >
                <Icon className={cn("size-5 shrink-0", step.done ? "text-success" : "text-muted-foreground")} aria-hidden />
                <span className={cn("min-w-0 flex-1", step.done ? "text-muted-foreground" : "font-medium")}>
                  {step.label}
                  {step.done && <span className="sr-only">, done</span>}
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
    </DashboardSection>
  );
}
