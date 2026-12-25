"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ArrowRight, CloudUpload, Copy, CreditCard, History, Landmark, MessageSquareText, PencilLine, Search, Wallet } from "lucide-react";
import { daysUntil, formatDate, formatDateTime, formatInr, localDateIso, plural } from "@/lib/format";
import { useCopy } from "@/lib/use-copy";
import { useToday } from "@/lib/use-today";
import type { Transaction, TransactionKind } from "@/lib/types";
import { cn } from "@/lib/utils";
import { usePendingTransactions, useVault, useVaultSync } from "@/lib/vault-store";
import { bankFlows, sumMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FilterChip } from "@/components/common/filter-chip";
import { Skeleton } from "@/components/ui/skeleton";
import { SegmentedControl } from "@/components/common/segmented-control";
import { Amount } from "@/components/money/amount";
import { MoneyFlow } from "@/components/money/money-flow";

type Tab = "manual" | "sms";

const PAGE = 30;

const targetIcon = { bankAccounts: Landmark, creditCards: CreditCard, holdings: Wallet } as const;

const modeLabel: Record<NonNullable<Transaction["mode"]>, string> = {
  set: "Balance set",
  spent: "Spent",
  paid: "Paid",
  move: "Moved",
};

const kindLabel: Record<Exclude<TransactionKind, "balance">, string> = {
  salary: "Salary",
  "pf-contribution": "PF contribution",
  "pf-adjustment": "PF adjustment",
  lend: "Lent",
  borrow: "Borrowed",
  repay: "Repayment",
  transfer: "Transfer",
};

type KindFilter = "all" | "salary" | "pf" | "repay" | "transfer";

const kindFilters: Record<KindFilter, string> = { all: "All", salary: "Salary", pf: "PF", repay: "Repayments", transfer: "Transfers" };

const kindsIn: Record<Exclude<KindFilter, "all">, TransactionKind[]> = {
  salary: ["salary"],
  pf: ["pf-contribution", "pf-adjustment"],
  repay: ["lend", "borrow", "repay"],
  transfer: ["transfer"],
};

function inKindFilter(entry: Transaction, filter: KindFilter) {
  return filter === "all" || (entry.kind !== undefined && kindsIn[filter].includes(entry.kind));
}

function describe(entry: Transaction) {
  if (entry.source === "sms") {
    const parts = [entry.direction === "credit" ? "Credited" : entry.direction === "debit" ? "Debited" : "Balance from SMS", entry.counterparty];
    return parts.filter(Boolean).join(" · ");
  }
  if (entry.undo) return "Undo";
  if (entry.idempotencyKey?.startsWith("card-bill:")) return "Card bill";
  if (entry.kind && entry.kind !== "balance") return kindLabel[entry.kind];
  if (entry.source === "edit") return "Edited";
  return modeLabel[entry.mode ?? "set"];
}

function byNewest(a: Transaction, b: Transaction) {
  return b.at.localeCompare(a.at);
}

const ALL_ACCOUNTS = "all";

function amountIn(entry: Transaction) {
  return entry.source === "sms" ? entry.amount : entry.delta !== undefined ? Math.abs(entry.delta) : entry.amount;
}

function matchesSearch(entry: Transaction, query: string) {
  const term = query.trim().toLowerCase();
  if (!term) return true;
  const digits = term.replace(/[₹,\s]/g, "");
  if (/^\d+(\.\d*)?$/.test(digits) && amountIn(entry)?.toFixed(2).startsWith(digits)) return true;
  return `${entry.title} ${describe(entry)}`.toLowerCase().includes(term);
}

function dayLabel(day: string, today: string) {
  const offset = daysUntil(day, today);
  return offset === 0 ? "Today" : offset === -1 ? "Yesterday" : formatDate(day);
}

function asText(entries: Transaction[]) {
  return entries
    .map((entry) => {
      const value = entry.source === "sms" ? entry.amount : entry.delta !== undefined ? entry.delta : (entry.amount ?? entry.to);
      return [formatDateTime(entry.at), entry.title, describe(entry), value === undefined ? "" : formatInr(value)].join("\t");
    })
    .join("\n");
}

type RowProps = { entry: Transaction; show: boolean; pending: boolean };

function TransactionRow({ entry, show, pending }: RowProps) {
  const Icon = entry.source === "sms" ? MessageSquareText : targetIcon[entry.target.collection];
  const known = entry.direction !== undefined || (entry.delta ?? 0) !== 0;
  const credit = entry.direction === "credit" || (entry.delta ?? 0) > 0;
  const delta = amountIn(entry);
  return (
    <li className="flex min-h-14 items-start gap-3 py-2.5">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-current/10 text-cat-bank" aria-hidden>
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <p className="truncate text-sm font-medium">{entry.title}</p>
          {delta !== undefined && (
            <span className="ml-auto text-sm whitespace-nowrap">
              {known && (
                <>
                  <span className="sr-only">{credit ? "plus" : "minus"} </span>
                  <span aria-hidden>{credit ? "+" : "−"}</span>
                </>
              )}
              <Amount value={delta} show={show} />
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {describe(entry)} · {formatDateTime(entry.at)}
        </p>
        {(entry.from !== undefined || entry.to !== undefined) && (
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs">
            {entry.from !== undefined && (
              <>
                <Amount value={entry.from} show={show} className="text-muted-foreground" />
                <ArrowRight className="size-3 shrink-0 text-muted-foreground" aria-label="to" />
              </>
            )}
            {entry.to !== undefined && <Amount value={entry.to} show={show} />}
          </p>
        )}
      </div>
      {pending && (
        <span className="shrink-0 rounded-md border border-warning/25 bg-warning/10 px-1.5 py-0.5 text-xs font-medium text-warning">Pending</span>
      )}
    </li>
  );
}

export function TransactionHistory({ show, targetId }: { show: boolean; targetId?: string }) {
  const { transactions } = useVault();
  const { phase } = useVaultSync();
  const pending = usePendingTransactions();
  const [tab, setTab] = useState<Tab>("manual");
  const [limit, setLimit] = useState(PAGE);
  const [kind, setKind] = useState<KindFilter>("all");
  const [query, setQuery] = useState("");
  const [account, setAccount] = useState(ALL_ACCOUNTS);

  const today = useToday();
  const { copy } = useCopy();
  const ofTarget = (entry: Transaction) => !targetId || entry.target.id === targetId;
  const pendingIds = new Set(pending.entries.map((entry) => entry.id));
  const manual = [...pending.entries, ...transactions.filter((entry) => entry.source !== "sms")].filter(ofTarget).sort(byNewest);
  const sms = transactions.filter((entry) => entry.source === "sms" && ofTarget(entry)).sort(byNewest);
  const inTab = tab === "manual" ? manual : sms;
  const accounts = [...new Map([...inTab].reverse().map((entry) => [entry.target.id, entry.title]))].sort((a, b) => a[1].localeCompare(b[1]));
  const chosen = accounts.some(([id]) => id === account) ? account : ALL_ACCOUNTS;
  const list = inTab.filter((entry) => inKindFilter(entry, kind) && matchesSearch(entry, query) && (chosen === ALL_ACCOUNTS || entry.target.id === chosen));
  const narrowed = Boolean(query.trim()) || chosen !== ALL_ACCOUNTS;
  const flows = bankFlows([...transactions, ...pending.entries]);
  const visible = list.slice(0, limit);
  const days = [...new Set(visible.map((entry) => localDateIso(new Date(entry.at))))];

  function dayNet(day: string) {
    return sumMoney(list.filter((entry) => localDateIso(new Date(entry.at)) === day).map((entry) => flows.get(entry.id)));
  }

  async function syncRecords() {
    try {
      const { synced, skipped } = await pending.sync();
      const extra = skipped ? ` ${plural(skipped, "record")} skipped because the item was deleted or already synced.` : "";
      toast.success(`${plural(synced, "transaction record")} synced.${extra}`);
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : "Transaction records didn't sync. Try again.");
    }
  }

  return (
    <section aria-labelledby="transaction-history" className="rounded-xl border bg-card p-4 shadow-card md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="transaction-history" className="text-base font-semibold tracking-tight">
          Transaction history
        </h2>
        {pending.available && (
          <Button
            variant={pending.entries.length ? "default" : "outline"}
            className="h-11 px-3 md:h-9"
            disabled={pending.syncing || pending.entries.length === 0}
            onClick={syncRecords}
          >
            <CloudUpload className={cn(pending.syncing && "motion-safe:animate-pulse")} aria-hidden />
            {pending.syncing ? "Syncing…" : "Sync transaction records"}
            {pending.entries.length > 0 && !pending.syncing && <span className="font-mono tabular-nums">{pending.entries.length}</span>}
          </Button>
        )}
      </div>
      {pending.available && (
        <p className="mt-1 text-xs text-muted-foreground" role="status">
          {pending.entries.length
            ? `${plural(pending.entries.length, "change")} saved on this phone only. Tap Sync transaction records to upload.`
            : "Changes you make on this phone stay here until you sync them."}
        </p>
      )}

      <SegmentedControl
        label="Transaction type"
        value={tab}
        onValueChange={(next) => {
          setTab(next);
          setKind("all");
          setAccount(ALL_ACCOUNTS);
          setLimit(PAGE);
        }}
        options={[
          { value: "manual", label: "Manual", icon: PencilLine, count: manual.length },
          { value: "sms", label: "SMS", icon: MessageSquareText, count: sms.length },
        ]}
        className="mt-3 flex w-full sm:w-auto"
      />

      {!targetId && show && <MoneyFlow transactions={transactions} today={today} />}

      {inTab.length > 0 && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setLimit(PAGE);
              }}
              placeholder="Search by name or amount"
              aria-label="Search transactions"
              autoComplete="off"
              enterKeyHint="search"
              className="h-11 pl-9 text-base md:h-9 md:text-sm"
            />
          </div>
          {!targetId && accounts.length > 1 && (
            <Select
              value={chosen}
              onValueChange={(next) => {
                setAccount(next);
                setLimit(PAGE);
              }}
            >
              <SelectTrigger aria-label="Account" className="w-full data-[size=default]:h-11 sm:w-48 md:data-[size=default]:h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_ACCOUNTS} className="min-h-11 md:min-h-8">
                  All accounts
                </SelectItem>
                {accounts.map(([id, title]) => (
                  <SelectItem key={id} value={id} className="min-h-11 md:min-h-8">
                    {title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      )}

      {tab === "manual" && (
      <div role="group" aria-label="Filter by type" className="mt-3 flex gap-2 overflow-x-auto pb-1">
        {(Object.keys(kindFilters) as KindFilter[]).map((id) => (
          <FilterChip
            key={id}
            active={kind === id}
            onClick={() => {
              setKind(id);
              setLimit(PAGE);
            }}
          >
            {kindFilters[id]}
          </FilterChip>
        ))}
      </div>
      )}

      {phase === "loading" ? (
        <div className="mt-3 space-y-3" aria-label="Loading transactions">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : list.length === 0 ? (
        <div className="mt-3 flex flex-col items-center rounded-lg border border-dashed px-4 py-8 text-center">
          <History className="size-5 text-muted-foreground" aria-hidden />
          <p className="mt-2 text-sm font-medium">{narrowed ? "No matching transactions" : kind !== "all" ? `No ${kindFilters[kind].toLowerCase()} transactions yet` : tab === "manual" ? "No manual changes yet" : "No SMS transactions yet"}</p>
          <p className="mt-1 max-w-xs text-xs text-muted-foreground">
            {narrowed
              ? "Try another name, amount or account."
              : tab === "manual"
              ? "Balance updates, spends and edits you make will show here."
              : "Transactions read from bank SMS on your Android phone will show here."}
          </p>
        </div>
      ) : (
        <>
          {days.map((day) => (
            <div key={day} className="mt-3">
              <div className="flex items-baseline justify-between gap-3 text-xs font-medium text-muted-foreground">
                <h3>{dayLabel(day, today)}</h3>
                {dayNet(day) !== 0 && (
                  <p>
                    Net <span className="font-mono">{dayNet(day) > 0 ? "+" : "−"}</span>
                    <Amount value={Math.abs(dayNet(day))} show={show} />
                  </p>
                )}
              </div>
              <ul className="divide-y">
                {visible
                  .filter((entry) => localDateIso(new Date(entry.at)) === day)
                  .map((entry) => (
                    <TransactionRow key={entry.id} entry={entry} show={show} pending={pendingIds.has(entry.id)} />
                  ))}
              </ul>
            </div>
          ))}
          {show && (
            <Button variant="ghost" className="mt-1 h-11 w-full text-muted-foreground md:h-9" onClick={() => copy(asText(list), "Transactions")}>
              <Copy aria-hidden />
              Copy as text
            </Button>
          )}
          {list.length > visible.length && (
            <Button variant="ghost" className="mt-1 h-11 w-full text-muted-foreground md:h-9" onClick={() => setLimit((value) => value + PAGE)}>
              Show more
            </Button>
          )}
        </>
      )}
    </section>
  );
}
