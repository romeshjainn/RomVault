"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Plus, Search, SearchX, X } from "lucide-react";
import { toast } from "sonner";
import type { Reminder } from "@/lib/types";
import {
  cardBillsInFilter,
  cardBillStatus,
  expiringInFilter,
  groupReminders,
  IMPORTANT_DATES_HREF,
  inReminderFilter,
  matchesReminder,
  reminderFilters,
  reminderStatusIds,
  withCompleted,
  type ReminderFilter,
} from "@/lib/important-dates";
import { getExpiringItems } from "@/lib/selectors";
import { getOpenBills } from "@/lib/card-bills";
import { getDebts } from "@/lib/finance/selectors";
import { haptic } from "@/lib/haptics";
import { localDateIso, nowIso, plural } from "@/lib/format";
import { refreshReminderPermission, requestReminderPermission } from "@/lib/reminders/native";
import { useTrackAccess, useVault } from "@/lib/vault-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toastWithUndo } from "@/components/common/undo-toast";
import { EmptyState } from "@/components/common/empty-state";
import { FilterChip } from "@/components/common/filter-chip";
import { FormOverlay } from "@/components/common/form-overlay";
import { storedFileRef } from "@/components/files/attachment-ref";
import { useBillActions } from "@/components/credit-cards/use-bill-actions";
import { useShowAmounts } from "@/components/money/use-show-amounts";
import { dueDebtsByStatus } from "@/components/important-dates/debt-due";
import { useReceiveSalary } from "@/components/important-dates/salary-received-sheet";
import { SalarySection } from "@/components/important-dates/salary-section";
import { isSalaryInView } from "@/lib/finance/selectors";
import { useSalaryEditor } from "@/components/important-dates/use-salary-editor";
import { NotificationNotice } from "@/components/important-dates/notification-notice";
import { ReminderDetail } from "@/components/important-dates/reminder-detail";
import { REMINDER_FORM_ID, ReminderForm } from "@/components/important-dates/reminder-form";
import { ReminderSection } from "@/components/important-dates/reminder-section";
import { ExpiringSection } from "@/components/important-dates/expiring-section";
import { useToggleReminder } from "@/components/important-dates/use-toggle-reminder";
import { useNow } from "@/components/important-dates/use-now";

type ImportantDatesViewProps = { initialId?: string; startAdding?: boolean; startAsBill?: boolean };

async function askForPermission() {
  if ((await refreshReminderPermission()) === "prompt") await requestReminderPermission();
}

export function ImportantDatesView({ initialId, startAdding, startAsBill = false }: ImportantDatesViewProps) {
  const state = useVault();
  const { reminders, actions } = state;
  const toggleReminder = useToggleReminder();
  const salaryEditor = useSalaryEditor();
  const receiving = useReceiveSalary();
  const billing = useBillActions();
  const [showAmounts] = useShowAmounts();
  const router = useRouter();
  const now = useNow();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ReminderFilter>("all");
  const [selected, setSelected] = useState({ id: initialId ?? null, open: Boolean(initialId) });
  const [form, setForm] = useState<{ open: boolean; key: number; editingId?: string; bill?: boolean }>({ open: Boolean(startAdding), key: 0, bill: startAsBill });
  const [link, setLink] = useState({ initialId, startAdding });

  if (link.initialId !== initialId || link.startAdding !== startAdding) {
    setLink({ initialId, startAdding });
    if (initialId && initialId !== link.initialId) setSelected({ id: initialId, open: true });
    if (startAdding && !link.startAdding) setForm((current) => ({ open: true, key: current.key + 1, bill: startAsBill }));
  }

  const checked = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!initialId || checked.current === initialId) return;
    checked.current = initialId;
    if (!reminders.some((reminder) => reminder.id === initialId)) toast.error("That reminder isn't in your vault anymore");
  }, [initialId, reminders]);

  const detail = reminders.find((reminder) => reminder.id === selected.id) ?? null;
  const editing = form.editingId ? reminders.find((reminder) => reminder.id === form.editingId) : undefined;
  const detailOpen = selected.open && detail !== null;

  const leaving = useRef(false);
  const linkConsumed = Boolean(initialId || startAdding) && !detailOpen && !form.open;
  useEffect(() => {
    if (!linkConsumed) return;
    if (leaving.current) {
      leaving.current = false;
      return;
    }
    checked.current = undefined;
    router.replace(IMPORTANT_DATES_HREF, { scroll: false });
  }, [linkConsumed, router]);

  useTrackAccess("reminders", selected.id, detailOpen);

  const groups = useMemo(() => groupReminders(reminders.filter((reminder) => matchesReminder(reminder, query) && inReminderFilter(reminder, filter, now)), now), [reminders, query, filter, now]);
  const totals = useMemo(() => groupReminders(reminders, now), [reminders, now]);
  const allExpiring = useMemo(() => getExpiringItems(state), [state]);
  const expiring = expiringInFilter(allExpiring, filter, query);
  const allCardBills = getOpenBills(state.creditCards, localDateIso(now));
  const cardBills = cardBillsInFilter(allCardBills, filter, query);
  const trimmed = query.trim();
  const debts = getDebts(state);
  const dueDebts = dueDebtsByStatus(debts, localDateIso(now));
  const hasDebts = dueDebts.overdue.length + dueDebts.today.length + dueDebts.upcoming.length > 0;
  const isEmpty = reminders.length === 0 && allExpiring.length === 0 && allCardBills.length === 0 && !hasDebts;
  const noResults = !isEmpty && !(hasDebts && filter === "all" && !trimmed) && expiring.length === 0 && cardBills.length === 0 && reminderStatusIds.every((status) => groups[status].length === 0);
  const allDone = !isEmpty && !trimmed && filter === "all" && totals.completed.length === reminders.length;
  const counts = { overdue: totals.overdue.length, today: totals.today.length, upcoming: totals.upcoming.length };
  for (const status of ["overdue", "today", "upcoming"] as const) counts[status] += dueDebts[status].length + allCardBills.filter((bill) => cardBillStatus(bill) === status).length;
  const summary = [
    counts.overdue > 0 && `${counts.overdue} overdue`,
    counts.today > 0 && `${counts.today} today`,
    `${counts.upcoming} upcoming`,
    allExpiring.length > 0 && `${allExpiring.length} expiring`,
  ]
    .filter(Boolean)
    .join(" · ");

  function openForm(editingId?: string) {
    if (editingId && reminders.find((reminder) => reminder.id === editingId)?.salary) {
      setSelected((current) => ({ ...current, open: false }));
      salaryEditor.open(editingId);
      return;
    }
    setSelected((current) => ({ ...current, open: false }));
    setForm((current) => ({ open: true, key: current.key + 1, editingId }));
  }

  function save(reminder: Reminder) {
    const current = reminders.find((item) => item.id === reminder.id);
    const next = current ? withCompleted(reminder, current.completedAt ?? null, reminder.updatedAt) : reminder;
    actions.save("reminders", next);
    const removed = (current?.files ?? []).filter((file) => storedFileRef(file) && !next.files.some((kept) => kept.id === file.id));
    if (removed.length) {
      void actions
        .discardAttachments(removed.map((file) => file.id))
        .then((failed) => {
          if (failed > 0)
            toast.warning(`Couldn't delete ${plural(failed, "removed file")} yet`, { description: "Vault will try again the next time it syncs." });
        })
        .catch(() => undefined);
    }
    setForm((state) => ({ ...state, open: false }));
    haptic("success");
    toast.success(`${next.bill ? "Bill" : "Date"} ${current ? "saved" : "added"}`);
    if (next.notify && !next.completedAt) void askForPermission().catch(() => undefined);
  }

  function toggle(reminder: Reminder) {
    if (reminder.salary) {
      setSelected((current) => ({ ...current, open: false }));
      receiving.receive();
      return;
    }
    if (toggleReminder(reminder)) setSelected((current) => ({ ...current, open: false }));
  }

  function changeNotify(reminder: Reminder, notify: boolean) {
    actions.save("reminders", { ...reminder, notify, updatedAt: nowIso() });
    if (notify) void askForPermission().catch(() => undefined);
  }

  function requestDelete(reminder: Reminder) {
    setSelected((current) => ({ ...current, open: false }));
    const undo = actions.remove("reminders", reminder.id);
    toastWithUndo(`${reminder.title} deleted`, undo);
  }

  return (
    <div className="space-y-6 md:space-y-8">
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold tracking-tight md:text-lg">Bills & dates</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">{isEmpty ? "Nothing saved yet" : summary}</p>
          </div>
          {!isEmpty && (
            <Button className="max-md:hidden h-11 px-3 md:h-9" onClick={() => openForm()}>
              <Plus aria-hidden />
              Add bill or date
            </Button>
          )}
        </div>
        <NotificationNotice />
        {!isEmpty && (
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search bills and dates"
              aria-label="Search bills and dates"
              autoComplete="off"
              enterKeyHint="search"
              className="h-11 bg-card pr-11 pl-9 text-base md:h-9 md:text-sm [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute top-1/2 right-0 size-11 -translate-y-1/2 text-muted-foreground md:right-1 md:size-7"
              >
                <X aria-hidden />
              </Button>
            )}
          </div>
        )}
        {!isEmpty && (
          <div role="group" aria-label="Filter" className="flex gap-2 overflow-x-auto pb-1">
            {(Object.keys(reminderFilters) as ReminderFilter[]).map((id) => (
              <FilterChip key={id} active={filter === id} onClick={() => setFilter(id)}>
                {reminderFilters[id]}
              </FilterChip>
            ))}
          </div>
        )}
      </div>

      {isEmpty ? (
        <EmptyState
          icon={CalendarClock}
          title="Never miss a bill or date"
          description="Save a bill, renewal or birthday. Vault can remind you before it's due."
        >
          <Button className="h-11 px-4 md:h-9" onClick={() => openForm()}>
            <Plus aria-hidden />
            Add bill or date
          </Button>
          <Button variant="outline" className="h-11 px-4 md:h-9" onClick={() => salaryEditor.open()}>
            Set up salary
          </Button>
        </EmptyState>
      ) : noResults ? (
        <EmptyState icon={SearchX} title={trimmed ? `Nothing matches “${trimmed}”` : `Nothing under “${reminderFilters[filter]}”`}
          description={trimmed ? "Try another name, an amount, a mobile number or a word from the note." : "Choose All to see everything."}
       >
          <Button variant="outline" className="h-11 px-4 md:h-9" onClick={() => { setQuery(""); setFilter("all"); }}>
            Show all
          </Button>
        </EmptyState>
      ) : (
        <>
          {filter === "all" && !trimmed && (!receiving.salary || isSalaryInView(receiving.salary)) && (
            <SalarySection
              salary={receiving.salary}
              configured={reminders.some((reminder) => reminder.salary)}
              show={showAmounts}
              onSetup={() => salaryEditor.open()}
              onEdit={() => salaryEditor.open(receiving.salary?.reminder.id ?? reminders.find((reminder) => reminder.salary)?.id)}
              onReceive={receiving.receive}
              onSkip={receiving.skip}
            />
          )}
          {allDone && !hasDebts && expiring.length === 0 && cardBills.length === 0 && <p className="rounded-xl border bg-card px-4 py-5 text-sm text-muted-foreground shadow-card">All caught up. New bills and dates will show here.</p>}
          {reminderStatusIds.map((status) => (
            <Fragment key={status}>
              {status === "upcoming" && <ExpiringSection items={expiring} />}
              <ReminderSection
                status={status}
                reminders={groups[status]}
                now={now}
                forceOpen={Boolean(trimmed)}
                onOpen={(reminder) => setSelected({ id: reminder.id, open: true })}
                onToggle={toggle}
                onEdit={(reminder) => openForm(reminder.id)}
                onDelete={requestDelete}
                debts={filter === "all" && !trimmed && status !== "completed" ? dueDebts[status] : undefined}
                cardBills={cardBills.filter((bill) => cardBillStatus(bill) === status)}
                onMarkPaid={billing.onMarkPaid}
                onAddBill={billing.onAddBill}
                show={showAmounts}
              />
            </Fragment>
          ))}
        </>
      )}

      {billing.overlay}
      {salaryEditor.overlay}
      {receiving.overlay}
      <ReminderDetail
        reminder={detail}
        now={now}
        open={detailOpen}
        onOpenChange={(open) => setSelected((current) => ({ ...current, open }))}
        onToggle={toggle}
        onNotifyChange={changeNotify}
        onEdit={(reminder) => openForm(reminder.id)}
        onDelete={requestDelete}
        onNavigate={() => {
          leaving.current = Boolean(initialId || startAdding);
          setSelected((current) => ({ ...current, open: false }));
        }}
      />
      <FormOverlay
        key={`form-${form.key}`}
        open={form.open}
        onOpenChange={(open) => setForm((current) => ({ ...current, open }))}
        title={form.editingId ? (editing?.bill ? "Edit bill" : "Edit date") : "Add bill or date"}
        formId={REMINDER_FORM_ID}
        submitLabel={form.editingId ? "Save changes" : "Add"}
      >
        <ReminderForm reminder={editing} startAsBill={form.bill} onSubmit={save} />
      </FormOverlay>
    </div>
  );
}
