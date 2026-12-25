"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowDownUp, ArrowLeftRight, Plus, Wallet, Zap } from "lucide-react";
import type { MoneyCategoryId, MoneyCountable } from "@/lib/types";
import { formatRelative, localDateIso } from "@/lib/format";
import {
  DEFAULT_MONEY_ORDER,
  getFinancialSummary,
  getMoneyCategoryTotals,
  getMoneySummary,
  getMoneyTrend,
  resolveMoneyOrder,
  sumMoney,
  type FinancialSummary,
  type MoneyCategory,
  type SummaryCategoryId,
  getMoveSources,
} from "@/lib/money";
import { cn } from "@/lib/utils";
import { daysLeftLabel, duesBefore, getOpenBills, summarizeBills } from "@/lib/card-bills";
import { useToday } from "@/lib/use-today";
import { nextSalary } from "@/lib/finance/selectors";
import { formatDate } from "@/lib/format";
import { useVault } from "@/lib/vault-store";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/common/empty-state";
import { getDebts } from "@/lib/finance/selectors";
import { Amount } from "@/components/money/amount";
import { CATEGORY_META, CategoryOrderList } from "@/components/money/category-order-list";
import { CibilScoreCard } from "@/components/money/cibil-score-card";
import { CreditUtilization } from "@/components/money/credit-utilization";
import { DebitCardsSection } from "@/components/money/debit-cards-section";
import { MoneyControls } from "@/components/money/money-controls";
import { MoneyOwedSection } from "@/components/money/money-owed-section";
import { PfInvestmentsSection } from "@/components/money/pf-investments-section";
import { MoneySection } from "@/components/money/money-section";
import { MoneyTrend } from "@/components/money/money-trend";
import { SmsSyncStatus } from "@/components/money/sms-sync-status";
import { TransactionHistory } from "@/components/money/transaction-history";
import { useMoneyEditor } from "@/components/money/use-money-editor";
import { useShowAmounts } from "@/components/money/use-show-amounts";
import { AmountsToggle } from "@/components/money/amounts-toggle";

type MoneyOverviewViewProps = { startAdding?: boolean };

const emptyText: Record<SummaryCategoryId, string> = {
  bank: "No bank accounts yet.",
  wallets: "No wallets yet.",
  cash: "No cash added yet.",
  investments: "No mutual funds or stocks yet.",
  cards: "No credit cards yet.",
};

const COUNTABLE_LABEL: Record<MoneyCountable, string> = { bank: "bank accounts", wallets: "wallets", cash: "cash", investments: "investments" };

function excludedLabel(excluded: MoneyCountable[]) {
  const text = new Intl.ListFormat("en", { type: "conjunction" }).format(excluded.map((id) => COUNTABLE_LABEL[id]));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

type SummaryTile = { label: string; value?: number; note?: string; href?: string; notCounted?: boolean };

function summaryTiles(
  { byCategory, byCategoryCounted, excluded, pf }: Pick<FinancialSummary, "byCategory" | "byCategoryCounted" | "excluded" | "pf">,
  salary: { amount: number; note: string } | undefined
): SummaryTile[] {
  const tile = (label: string, ids: SummaryCategoryId[], full: number, counted: number): SummaryTile | undefined => {
    if (full === 0) return undefined;
    const left = ids.filter((id) => excluded.includes(id as MoneyCountable));
    if (left.length === ids.length) return { label, value: full, note: "Not in total", notCounted: true };
    return { label, value: counted, note: left.length > 0 ? `${excludedLabel(left as MoneyCountable[])} not counted` : undefined };
  };
  return [
    tile("Wallet balance", ["wallets", "cash"], sumMoney([byCategory.wallets, byCategory.cash]), sumMoney([byCategoryCounted.wallets, byCategoryCounted.cash])),
    salary ? { label: "Salary in hand", value: salary.amount, note: salary.note } : { label: "Salary", note: "Not set up", href: "/notes/dates" },
    tile("Investments", ["investments"], sumMoney([byCategory.investments, -pf]), sumMoney([byCategory.investments, -pf])),
    tile("PF", ["investments"], pf, pf),
  ].filter((item): item is SummaryTile => item !== undefined);
}

function scrollToSection(id: string) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById(id)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
}

function openControls() {
  scrollToSection("money-controls");
  document.getElementById("money-controls-trigger")?.focus({ preventScroll: true });
}

const sameOrder = (a: readonly MoneyCategoryId[], b: readonly MoneyCategoryId[]) => a.length === b.length && a.every((id, index) => id === b[index]);

export function MoneyOverviewView({ startAdding = false }: MoneyOverviewViewProps) {
  const state = useVault();
  const { actions, preferences } = state;
  const [show] = useShowAmounts();
  const [reordering, setReordering] = useState(false);
  const editor = useMoneyEditor(startAdding);
  const summary = getMoneySummary(state);
  const { categories, surplus, net, updatedOn, count, hasDues } = summary;
  const { totalMoney: total, cardLiabilities: outstanding, personalDebts: owed, receivables, pf, byCategory, byCategoryCounted, excluded } = getFinancialSummary(state, summary);
  const firstRun = count === 0 && state.debitCards.length === 0 && getDebts(state).length === 0;

  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id || count === 0) return;
    scrollToSection(id);
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  }, [count]);
  const today = useToday();
  const bills = getOpenBills(state.creditCards, today);
  const dues = summarizeBills(bills).due;
  const nextBill = bills[0];
  const [year, month] = today.split("-").map(Number);
  const monthEnd = localDateIso(new Date(year, month, 0));
  const outflow = duesBefore(state.reminders, bills, monthEnd);
  const salary = nextSalary(state, today);
  const cardAmount = dues || outstanding || surplus;
  const cardState = dues > 0 ? "Due" : outstanding > 0 ? "Owed" : surplus > 0 ? "Credit balance" : "Nothing to pay";
  const order = resolveMoneyOrder(preferences.moneyOrder);
  const hasCash = state.holdings.some((holding) => holding.kind === "cash");

  const tiles = summaryTiles({ byCategory, byCategoryCounted, excluded, pf }, salary ? { amount: salary.config.amount, note: `Expected ${formatDate(salary.dueOn)}` } : undefined);
  const excludedText = excludedLabel(excluded);

  const byId = (id: SummaryCategoryId) => categories.find((item) => item.id === id)!;
  const summaryByCategory: Partial<Record<MoneyCategoryId, MoneyCategory>> = {
    "bank-accounts": byId("bank"),
    wallets: { ...byId("wallets"), label: CATEGORY_META.wallets.label, entries: [...byId("wallets").entries, ...byId("cash").entries] },
    "credit-cards": byId("cards"),
  };
  const addKinds: Partial<Record<MoneyCategoryId, MoneyCategory["kinds"]>> = {
    wallets: hasCash ? ["wallet"] : ["wallet", "cash"],
  };
  const sectionIds: Partial<Record<MoneyCategoryId, SummaryCategoryId>> = {
    "bank-accounts": "bank",
    wallets: "wallets",
    "credit-cards": "cards",
  };

  function renderCategory(id: MoneyCategoryId) {
    if (id === "money-owed") return <MoneyOwedSection key={id} show={show} personalDebts={owed} receivables={receivables} />;
    if (id === "pf-investments")
      return (
        <PfInvestmentsSection
          key={id}
          entries={byId("investments").entries}
          show={show}
          pf={pf}
          total={byCategory.investments}
          onAddInvestment={() => editor.add(["mutual-fund", "stock"])}
          onEdit={editor.edit}
          onDelete={editor.requestDelete}
        />
      );
    if (id === "debit-cards") return <DebitCardsSection key={id} cards={state.debitCards} accounts={state.bankAccounts} />;
    const category = summaryByCategory[id]!;
    const sectionId = sectionIds[id]!;
    const label = CATEGORY_META[id].label;
    return (
      <MoneySection
        key={id}
        id={sectionId}
        label={label}
        icon={category.icon}
        tint={category.tint}
        tag={CATEGORY_META[id].tag}
        entries={category.entries}
        emptyText={id === "wallets" ? "No wallets or cash yet." : emptyText[sectionId]}
        show={show}
        onEdit={editor.edit}
        onDelete={editor.requestDelete}
        footer={
          id === "credit-cards" && state.creditCards.length > 0 ? (
            <div className="border-t px-4 pt-2 pb-3 md:px-5">
              <CreditUtilization cards={state.creditCards} show={show} />
            </div>
          ) : undefined
        }
      >
        <Button
          variant="ghost"
          size="icon"
          className="size-11 text-muted-foreground md:size-9"
          aria-label={`Add to ${label}`}
          onClick={() => editor.add(addKinds[id] ?? category.kinds)}
        >
          <Plus aria-hidden />
        </Button>
      </MoneySection>
    );
  }

  if (firstRun)
    return (
      <div className="space-y-4 md:space-y-6">
        <EmptyState icon={Wallet} title="Add your money" description="Start with a bank account or a credit card to see your total in one place.">
          <Button className="h-11 md:h-9" onClick={() => editor.add(["bank"])}>
            Add a bank account
          </Button>
          <Button variant="outline" className="h-11 md:h-9" onClick={() => editor.add(["credit-card"])}>
            Add a credit card
          </Button>
          <Button variant="outline" className="h-11 md:h-9" asChild>
            <Link href="/notes/dates">Set up salary</Link>
          </Button>
          <Button variant="ghost" className="h-11 md:h-9" onClick={() => editor.add()}>
            <Plus aria-hidden />
            Add
          </Button>
        </EmptyState>
        <SmsSyncStatus />
        {state.transactions.length > 0 && <TransactionHistory show={show} />}
        <MoneyControls />
        <CibilScoreCard />
        {editor.overlays}
      </div>
    );

  return (
    <div className="space-y-4 md:space-y-6">
      <section aria-label="Total money" className="rounded-2xl border border-cat-bank/20 bg-cat-bank/10 p-4 shadow-card md:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm text-muted-foreground">{hasDues ? "Left after paying your dues" : "Total money"}</h2>
            <p className="mt-1 text-3xl font-bold tracking-tight wrap-anywhere md:text-4xl">
              <Amount value={hasDues ? net : total} show={show} />
            </p>
          </div>
          <AmountsToggle className="-mt-2 -mr-2" />
        </div>

        {hasDues && (
          <ul aria-label="How this adds up" className="mt-3 divide-y rounded-xl border bg-card px-3 text-sm">
            {[
              { label: "Total money", value: total, sign: "", target: "your-money", shown: true },
              { label: "Card credit balance", value: surplus, sign: "+", target: "cards", shown: surplus > 0 },
              { label: "Owed on cards", value: outstanding, sign: "−", target: "cards", shown: state.creditCards.length > 0 },
              { label: "Money you owe", value: owed, sign: "−", target: "money-owed", shown: owed > 0 },
            ]
              .filter((line) => line.shown)
              .map((line) => (
                <li key={line.label}>
                  <button
                    type="button"
                    onClick={() => scrollToSection(line.target)}
                    className="flex min-h-11 w-full items-center justify-between gap-3 text-left outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:min-h-9"
                  >
                    <span className="text-muted-foreground">
                      {line.sign && (
                        <span aria-hidden className="mr-1.5 inline-block w-2.5 font-mono">
                          {line.sign}
                        </span>
                      )}
                      {line.sign && <span className="sr-only">{line.sign === "+" ? "plus " : "minus "}</span>}
                      {line.label}
                    </span>
                    <Amount value={line.value} show={show} className="text-right font-medium" />
                  </button>
                </li>
              ))}
          </ul>
        )}

        <MoneyTrend points={getMoneyTrend(summary, today)} show={show} hasDues={hasDues} />

        {(state.creditCards.length > 0 || tiles.length > 0) && (
          <dl className="mt-3 grid grid-cols-2 gap-2">
            {state.creditCards.length > 0 && (
              <div className="col-span-2 rounded-xl border bg-card px-3 py-2">
                <dt className="text-xs text-muted-foreground">Credit cards</dt>
                <dd className="mt-0.5">
                  <p className={cn("flex flex-wrap items-baseline gap-x-1.5 text-xl font-semibold wrap-anywhere", (dues > 0 || outstanding > 0) && "text-destructive", cardState === "Credit balance" && "text-cat-bank")}>
                    <span className="text-sm">{cardState}</span>
                    {cardAmount > 0 && <Amount value={cardAmount} show={show} />}
                    {surplus > 0 && cardState !== "Credit balance" && (
                      <span className="ml-auto text-sm text-cat-bank">
                        Credit balance <Amount value={surplus} show={show} />
                      </span>
                    )}
                  </p>
                  <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                    {nextBill ? <span>{daysLeftLabel(nextBill)}</span> : outstanding > 0 && <span>No bill due</span>}
                    {dues > 0 && outstanding > 0 && (
                      <span>
                        Total owed <Amount value={outstanding} show={show} />
                      </span>
                    )}
                  </p>
                </dd>
              </div>
            )}
            {tiles.map((tile) => (
              <div key={tile.label} className={cn("rounded-xl border bg-card px-3 py-2", tile.notCounted && "bg-transparent")}>
                <dt className="text-xs text-muted-foreground">{tile.label}</dt>
                <dd className={cn("mt-0.5 text-base font-semibold wrap-anywhere", tile.notCounted && "text-muted-foreground")}>
                  {tile.value !== undefined && <Amount value={tile.value} show={show} />}
                  {tile.note && <span className="block text-xs font-normal text-muted-foreground">{tile.note}</span>}
                  {tile.href && (
                    <Link
                      href={tile.href}
                      className="relative block text-xs font-medium text-primary underline-offset-4 outline-none after:absolute after:-inset-y-3 after:-inset-x-1 hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Set up salary
                    </Link>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        )}

        {receivables > 0 && (
          <p className="mt-3 text-xs text-muted-foreground">
            Owed to you <Amount value={receivables} show={show} className="font-medium text-foreground" />. Not counted in your total.
          </p>
        )}

        {excluded.length > 0 && (
          <p className="mt-3 text-xs text-muted-foreground">
            {excludedText} not counted.{" "}
            <button
              type="button"
              onClick={openControls}
              className="relative font-medium text-primary underline-offset-4 outline-none after:absolute after:-inset-x-1 after:-inset-y-3 hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              Change
            </button>
          </p>
        )}

        {updatedOn && <p className="mt-3 text-xs text-muted-foreground">Last updated {formatRelative(updatedOn)}</p>}

        <div className="mt-3 flex gap-2">
          {count > 0 && (
            <Button className="h-11 flex-1 px-4 sm:flex-none md:h-9" asChild>
              <Link href="/money/update">
                <Zap aria-hidden />
                Quick update
              </Link>
            </Button>
          )}
          <Button
            variant={count > 0 ? "outline" : "default"}
            className="h-11 flex-1 px-4 sm:flex-none md:h-9"
            onClick={() => editor.add()}
          >
            <Plus aria-hidden />
            Add
          </Button>
          {getMoveSources(state).length > 0 && (
            <Button variant="outline" className="h-11 flex-1 px-4 sm:flex-none md:h-9" onClick={editor.move}>
              <ArrowLeftRight aria-hidden />
              Move
              <span className="sr-only"> money</span>
            </Button>
          )}
        </div>
      </section>

      {outflow.total > 0 && (
        <p className="rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground shadow-card">
          <Amount value={outflow.total} show={show} className="font-medium text-foreground" /> in bills and card dues before {formatDate(monthEnd)}
          {state.bankAccounts.length > 0 && (
            <>
              {" · "}
              <Amount value={byCategory.bank} show={show} className="font-medium text-foreground" /> in bank
            </>
          )}
        </p>
      )}

      <SmsSyncStatus />

      {reordering ? (
        <CategoryOrderList
          order={order}
          totals={getMoneyCategoryTotals(state)}
          show={show}
          isDefault={sameOrder(order, DEFAULT_MONEY_ORDER)}
          onChange={(next) => actions.setPreference("moneyOrder", next)}
          onRestore={() => actions.setPreference("moneyOrder", [...DEFAULT_MONEY_ORDER])}
          onDone={() => setReordering(false)}
        />
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <h2 id="your-money" className="scroll-mt-20 text-base font-semibold tracking-tight">Your money</h2>
            <Button variant="outline" className="h-11 gap-1.5 px-3 md:h-9" onClick={() => setReordering(true)}>
              <ArrowDownUp aria-hidden />
              Reorder
            </Button>
          </div>
          <div className="space-y-3 md:space-y-4">{order.map(renderCategory)}</div>
        </>
      )}

      <TransactionHistory show={show} />

      <MoneyControls />

      <CibilScoreCard />

      {editor.overlays}
    </div>
  );
}
