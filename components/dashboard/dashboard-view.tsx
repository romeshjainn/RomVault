"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Plus, Vault } from "lucide-react";
import { useVault } from "@/lib/vault-store";
import { useVaultSession } from "@/lib/vault/session-provider";
import { getCounts, getExpiringItems, totalItems } from "@/lib/selectors";
import { getExpectedBills, getOpenBills } from "@/lib/card-bills";
import { getFinancialSummary, getMoneySummary, getMoneyTrend } from "@/lib/money";
import { getDebts } from "@/lib/finance/selectors";
import { getPasswordHealth } from "@/lib/password-health";
import { IMPORTANT_DATES_HREF, upcomingReminders } from "@/lib/important-dates";
import { localDateIso, plural } from "@/lib/format";
import { useToday } from "@/lib/use-today";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/common/empty-state";
import { QuickAddMenu } from "@/components/layout/quick-add-menu";
import { DashboardHeader } from "@/components/dashboard/dashboard-header";
import { AttentionList } from "@/components/dashboard/attention-list";
import { getAttentionItems, isAttentionBill } from "@/components/dashboard/attention-items";
import { cardsNote, debtsNote, totalNote } from "@/components/dashboard/kpi-notes";
import { BillAlerts } from "@/components/dashboard/bill-alerts";
import { ModuleGrid } from "@/components/dashboard/module-grid";
import { MoneyKpis } from "@/components/dashboard/money-kpis";
import { PinnedModules } from "@/components/dashboard/pinned-modules";
import { QuickActions } from "@/components/dashboard/quick-actions";
import { SalaryCard } from "@/components/dashboard/salary-card";
import { SetupChecklist } from "@/components/dashboard/setup-checklist";
import { ReminderPrompt } from "@/components/dashboard/reminder-prompt";
import { useBillActions } from "@/components/credit-cards/use-bill-actions";
import { useNow } from "@/components/important-dates/use-now";
import { useShowAmounts } from "@/components/money/use-show-amounts";

const DUE_WINDOW_DAYS = 7;

function greetingFor(hour: number) {
  if (hour < 5) return "Good evening";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

const statusLinkClass = "rounded-sm font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";

type StatusPart = { key: string; text: string; href: string };

function statusParts(urgentBills: number, dueDates: number, expiring: number): StatusPart[] {
  const parts: (StatusPart | false)[] = [
    urgentBills > 0 && { key: "bills", text: `${plural(urgentBills, "card bill")} ${urgentBills === 1 ? "needs" : "need"} attention`, href: "/credit-cards" },
    dueDates > 0 && { key: "dates", text: `${plural(dueDates, "reminder")} this week`, href: IMPORTANT_DATES_HREF },
    expiring > 0 && { key: "renew", text: `${plural(expiring, "item")} to renew`, href: "#home-attention" },
  ];
  return parts.filter((part): part is StatusPart => Boolean(part));
}

function StatusLine({ parts }: { parts: StatusPart[] }) {
  if (parts.length === 0) return "Everything is up to date";
  return parts.map((part, index) => (
    <span key={part.key}>
      {index > 0 && (index === parts.length - 1 ? " and " : ", ")}
      <Link href={part.href} className={statusLinkClass}>
        {part.text}
      </Link>
    </span>
  ));
}

const EXPIRED_HIDE_DAYS = 30;

export function DashboardView() {
  const state = useVault();
  const session = useVaultSession();
  const now = useNow();
  const today = useToday();
  const [show] = useShowAmounts();
  const billing = useBillActions();
  const { summary, moneySummary } = useMemo(() => ({ summary: getFinancialSummary(state), moneySummary: getMoneySummary(state) }), [state]);
  const trend = useMemo(() => getMoneyTrend(moneySummary, today), [moneySummary, today]);
  const counts = { ...getCounts(state), "/money": state.holdings.length };

  if (totalItems(state) === 0) {
    return (
      <div className="space-y-10">
        <EmptyState icon={Vault} title="Nothing stored yet" description="Add your first document, card or password to see it here.">
          <QuickAddMenu align="center">
            <Button className="h-11 gap-1.5 px-4 md:h-9">
              <Plus aria-hidden />
              Add item
            </Button>
          </QuickAddMenu>
        </EmptyState>
        <SetupChecklist counts={counts} />
        <ModuleGrid counts={counts} />
      </div>
    );
  }

  const expiring = getExpiringItems(state).filter((item) => item.status.days >= -EXPIRED_HIDE_DAYS);
  const cardBills = getOpenBills(state.creditCards, today);
  const expectedBills = getExpectedBills(state.creditCards, today);
  const dueDates = upcomingReminders(state.reminders, now, DUE_WINDOW_DAYS).filter((reminder) => !reminder.salary);
  const urgentBills = cardBills.filter(isAttentionBill).length;
  const todayIso = localDateIso(now);
  const kpiNotes = {
    total: totalNote(moneySummary, todayIso),
    cards: cardsNote(cardBills),
    debts: debtsNote(getDebts(state), todayIso),
  };
  const attention = getAttentionItems({
    bills: [],
    reminders: dueDates,
    expiring,
    atRiskPasswords: getPasswordHealth(state.credentials).atRisk,
    hasRecoveryKey: session.status === "unlocked" ? session.hasRecoveryKey : undefined,
    lastBackupAt: state.preferences.lastBackupAt,
    totalItems: totalItems(state),
    now,
  });
  const showCarousel = cardBills.length + expectedBills.length > 0;
  const hasMoney = state.bankAccounts.length + state.holdings.length + state.creditCards.length + (state.preferences.moneyOwed?.length ?? 0) + (state.debts?.length ?? 0) > 0;
  const firstName = state.profile.name.trim().split(/\s+/)[0];

  return (
    <div className="flex flex-col gap-6 md:gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      <DashboardHeader
        className="lg:col-span-2"
        greeting={greetingFor(now.getHours())}
        name={firstName}
        date={now.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}
        status={<StatusLine parts={statusParts(urgentBills, dueDates.length, expiring.length)} />}
      />

      <div className="flex min-w-0 flex-col gap-6 max-lg:contents md:gap-8 lg:col-start-2 lg:row-start-2">
        <MoneyKpis summary={summary} notes={kpiNotes} trend={trend} hasMoney={hasMoney} show={show} className="max-lg:order-1" />
        <QuickActions className="max-lg:order-6" />
      </div>

      <div className="flex min-w-0 flex-col gap-6 max-lg:contents md:gap-8 lg:col-start-1 lg:row-start-2">
        <SetupChecklist counts={counts} className="max-lg:order-1" />
        <SalaryCard show={show} className="max-lg:order-2" />
        <div className="space-y-3 max-lg:order-3">
          <AttentionList items={attention} show={show} billsDue={urgentBills + expectedBills.length > 0} />
        </div>
        {showCarousel && (
          <div className="space-y-3 max-lg:order-3">
            <BillAlerts bills={cardBills} expected={expectedBills} show={show} onMarkPaid={billing.onMarkPaid} onAddBill={billing.onAddBill} />
            <ReminderPrompt />
          </div>
        )}
        <PinnedModules counts={counts} className="max-lg:order-4" />
        <ModuleGrid counts={counts} pinned={state.preferences.pinnedModules} className="max-lg:order-5" />
      </div>

      {billing.overlay}
    </div>
  );
}
