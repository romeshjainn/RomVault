"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CreditCard as CardIcon, Plus } from "lucide-react";
import { toast } from "sonner";
import type { CreditCard } from "@/lib/types";
import { cn } from "@/lib/utils";
import { lastFour, plural } from "@/lib/format";
import { amount, owedOf } from "@/lib/credit-cards";
import { sumMoney } from "@/lib/money";
import { creditCardFace } from "@/lib/cards";
import { byId } from "@/lib/selectors";
import { withBillingDays } from "@/lib/card-bills";
import { haptic } from "@/lib/haptics";
import { useSettled } from "@/lib/use-settled";
import { useToday } from "@/lib/use-today";
import { useVault, useTrackAccess } from "@/lib/vault-store";
import { Button } from "@/components/ui/button";
import { FilterChip } from "@/components/common/filter-chip";
import { toastWithUndo } from "@/components/common/undo-toast";
import { EmptyState } from "@/components/common/empty-state";
import { CreditCardCarousel } from "@/components/credit-cards/credit-card-carousel";
import { CreditCardDetails } from "@/components/credit-cards/credit-card-details";
import { ADD_CARD_HINT, CreditCardFormSheet } from "@/components/credit-cards/credit-card-form-sheet";
import { CardList } from "@/components/finance/card-list";
import { CardViewSwitch, type CardView } from "@/components/finance/card-view-switch";
import { BankMark } from "@/components/cards/bank-mark";
import { cardDues, duesWord } from "@/components/credit-cards/card-dues";
import { CardKindSwitch } from "@/components/cards/card-kind-switch";
import { useCardReveal } from "@/components/cards/use-card-reveal";
import { useBillActions } from "@/components/credit-cards/use-bill-actions";
import { ReminderNote } from "@/components/credit-cards/reminder-note";
import { CardPortfolio } from "@/components/credit-cards/card-portfolio";
import { CARD_STATUS_FILTERS, cardStatusLabels, matchesStatus, statusCounts, type CardStatusFilter } from "@/components/credit-cards/card-status";
import { Amount } from "@/components/money/amount";
import { useShowAmounts } from "@/components/money/use-show-amounts";
import { AmountsToggle } from "@/components/money/amounts-toggle";

type CreditCardsViewProps = { initialId?: string; startAdding?: boolean };

export function CreditCardsView({ initialId, startAdding = false }: CreditCardsViewProps) {
  const { creditCards: cards, bankAccounts, actions } = useVault();
  const router = useRouter();
  const billing = useBillActions();
  const today = useToday();
  const [showAmounts] = useShowAmounts();
  const [selectedId, setSelectedId] = useState(initialId ?? "");
  const [prevInitialId, setPrevInitialId] = useState(initialId);
  const [filter, setFilter] = useState<CardStatusFilter>("all");
  const reveal = useCardReveal("creditCards");
  const [view, setView] = useState<CardView>("cards");
  const [formOpen, setFormOpen] = useState(startAdding);
  const [prevStartAdding, setPrevStartAdding] = useState(startAdding);
  const [editing, setEditing] = useState<CreditCard | undefined>();
  const [openSections, setOpenSections] = useState<string[]>([]);

  if (initialId !== prevInitialId) {
    setPrevInitialId(initialId);
    if (initialId) {
      setSelectedId(initialId);
      setFilter("all");
    }
  }
  if (startAdding !== prevStartAdding) {
    setPrevStartAdding(startAdding);
    if (startAdding) {
      setEditing(undefined);
      setOpenSections([]);
      setFormOpen(true);
    }
  }

  useEffect(() => {
    if (startAdding && !formOpen) router.replace("/credit-cards", { scroll: false });
  }, [startAdding, formOpen, router]);

  const withDues = cards.filter((card) => owedOf(card) > 0).length;
  const counts = statusCounts(cards, today);
  const statuses = CARD_STATUS_FILTERS.filter((status) => status === "all" || counts[status] > 0);
  const activeFilter = statuses.includes(filter) ? filter : "all";
  const shown = cards.filter((card) => matchesStatus(card, activeFilter, today));
  const selected = byId(shown, selectedId) ?? shown[0];
  const settledId = useSettled(selected?.id);
  useTrackAccess("creditCards", settledId === selected?.id ? settledId : undefined);

  function select(id: string) {
    setSelectedId(id);
    reveal.hide();
  }

  function chooseFilter(next: CardStatusFilter) {
    setFilter(next);
    reveal.hide();
  }

  function openForm(card?: CreditCard, sections: string[] = []) {
    setEditing(card);
    setOpenSections(sections);
    setFormOpen(true);
  }

  function handleSave(card: CreditCard) {
    actions.save("creditCards", editing ? withBillingDays(editing, card) : card);
    if (!matchesStatus(card, activeFilter, today)) setFilter("all");
    select(card.id);
    setFormOpen(false);
    haptic("success");
    toast.success(editing ? `${card.nickname} saved` : `${card.nickname} added`);
  }

  function requestDelete(card: CreditCard) {
    const undo = actions.remove("creditCards", card.id);
    toastWithUndo(`${card.nickname} deleted`, undo);
  }

  const overlays = (
    <>
      {billing.overlay}
      <CreditCardFormSheet open={formOpen} onOpenChange={setFormOpen} card={editing} openSections={openSections} onSave={handleSave} />
    </>
  );

  if (cards.length === 0) {
    return (
      <div className="space-y-4">
        <CardKindSwitch />
        <EmptyState
          icon={CardIcon}
          title="No credit cards yet"
          description={ADD_CARD_HINT}
        >
          <Button className="h-11 px-4 md:h-9" onClick={() => openForm()}>
            <Plus aria-hidden />
            Add card
          </Button>
        </EmptyState>
        {overlays}
      </div>
    );
  }

  return (
    <>
      <div className="space-y-4 md:space-y-6">
        <CardKindSwitch />
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight md:text-lg">Your credit cards</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              <Amount value={sumMoney(cards.map(owedOf))} show={showAmounts} className="font-semibold text-foreground" /> owed across{" "}
              {plural(cards.length, "card")}
              {withDues > 0 && ` · ${withDues} with dues`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <CardViewSwitch
              value={view}
              count={cards.length}
              onChange={(next) => {
                reveal.hide();
                setView(next);
              }}
            />
            <AmountsToggle />
            <Button className="h-11 px-3 max-md:hidden md:h-9" onClick={() => openForm()}>
              <Plus aria-hidden />
              Add card
            </Button>
          </div>
        </div>

        <CardPortfolio cards={cards} today={today} show={showAmounts} />

        <div
          role="group"
          aria-label="Filter by bill status"
          className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0"
        >
          {statuses.map((id) => (
            <FilterChip key={id} active={activeFilter === id} onClick={() => chooseFilter(id)}>
              {cardStatusLabels[id]}
              <span className={cn("font-mono text-xs tabular-nums", activeFilter === id ? "text-primary-foreground/80" : "text-muted-foreground")}>{counts[id]}</span>
            </FilterChip>
          ))}
        </div>

        {selected && (
          <>
            <section aria-label="Credit cards" className="min-w-0">
              {view === "list" ? (
                <CardList
                  items={shown}
                  selectedId={selected.id}
                  onSelect={select}
                  getId={(card) => card.id}
                  label="Your credit cards"
                  getRow={(card) => {
                    const face = creditCardFace(card);
                    const dues = cardDues(card, today);
                    const ending = lastFour(card.number);
                    return {
                      leading: <BankMark bank={face.bank} bankName={face.bankName} size="sm" />,
                      title: card.nickname,
                      meta: [face.bankName, ending && `•••• ${ending}`].filter(Boolean).join(" · "),
                      value:
                        dues.kind === "clear" ? (
                          duesWord(dues, false)
                        ) : (
                          <>
                            <span className="font-mono tabular-nums">{amount(dues.amount, showAmounts)}</span> {duesWord(dues, dues.tone === "overdue")}
                          </>
                        ),
                    };
                  }}
                />
              ) : (
                <CreditCardCarousel cards={shown} selectedId={selected.id} reveal={reveal} showAmounts={showAmounts} onSelect={select} />
              )}
            </section>

            <CreditCardDetails
              key={selected.id}
              card={selected}
              autopayAccount={selected.autopay ? byId(bankAccounts, selected.autopayAccountId) : undefined}
              showAmounts={showAmounts}
              onEdit={() => openForm(selected)}
              onAddMissing={(sections) => openForm(selected, sections)}
              onMarkPaid={(statement) => billing.markPaid(selected, statement)}
              onEditBill={(statement) => billing.editBill(selected, statement)}
              onDelete={() => requestDelete(selected)}
            />
            <ReminderNote />
          </>
        )}
      </div>
      {overlays}
    </>
  );
}
