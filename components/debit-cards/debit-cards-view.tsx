"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Link2, Plus, WalletCards } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { BankAccount, DebitCard } from "@/lib/types";
import { debitCardFace, getCardExpiry } from "@/lib/cards";
import { expiryTextClass, lastFour, needsRenewal, plural } from "@/lib/format";
import { accountLabel, byId } from "@/lib/selectors";
import { haptic } from "@/lib/haptics";
import { useSettled } from "@/lib/use-settled";
import { useVault, useTrackAccess } from "@/lib/vault-store";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/common/empty-state";
import { FormOverlay } from "@/components/common/form-overlay";
import { toastWithUndo } from "@/components/common/undo-toast";
import { CardKindSwitch } from "@/components/cards/card-kind-switch";
import { PaymentCard } from "@/components/cards/payment-card";
import { CardBack } from "@/components/cards/card-back";
import { useCardReveal } from "@/components/cards/use-card-reveal";
import { FlipCard } from "@/components/finance/flip-card";
import { CardList } from "@/components/finance/card-list";
import { CardViewSwitch, type CardView } from "@/components/finance/card-view-switch";
import { BankMark } from "@/components/cards/bank-mark";
import { DebitCardDetails } from "@/components/debit-cards/debit-card-details";
import { DEBIT_CARD_FORM_ID, DebitCardForm } from "@/components/debit-cards/debit-card-form";
import { RevealedForm } from "@/components/cards/revealed-form";

type DebitCardsViewProps = { initialId?: string; startAdding?: boolean; accountId?: string };

function faceOf(card: DebitCard, accounts: BankAccount[]) {
  return debitCardFace(card, byId(accounts, card.accountId));
}

function nameOf(card: DebitCard, accounts: BankAccount[]) {
  return card.nickname || `${faceOf(card, accounts).bankName} debit card`;
}

export function DebitCardsView({ initialId, startAdding = false, accountId }: DebitCardsViewProps) {
  const { debitCards: cards, bankAccounts: accounts, actions } = useVault();
  const router = useRouter();
  const [selectedId, setSelectedId] = useState(initialId ?? "");
  const reveal = useCardReveal("debitCards");
  const [view, setView] = useState<CardView>("cards");
  const [formOpen, setFormOpen] = useState(startAdding);
  const [formKey, setFormKey] = useState(0);
  const [editing, setEditing] = useState<DebitCard | undefined>();
  const [openMore, setOpenMore] = useState(false);
  const [prevInitialId, setPrevInitialId] = useState(initialId);
  const [prevStartAdding, setPrevStartAdding] = useState(startAdding);

  if (initialId !== prevInitialId) {
    setPrevInitialId(initialId);
    if (initialId) setSelectedId(initialId);
  }
  if (startAdding !== prevStartAdding) {
    setPrevStartAdding(startAdding);
    if (startAdding) {
      setEditing(undefined);
      setOpenMore(false);
      setFormKey((key) => key + 1);
      setFormOpen(true);
    }
  }

  useEffect(() => {
    if (startAdding && !formOpen) router.replace("/debit-cards", { scroll: false });
  }, [startAdding, formOpen, router]);

  const selected = byId(cards, selectedId) ?? cards[0];
  const settledId = useSettled(selected?.id);
  useTrackAccess("debitCards", settledId === selected?.id ? settledId : undefined);
  const expiries = cards.map((card) => getCardExpiry(card.expiry)?.tone);
  const soon = expiries.filter((tone) => tone !== "expired" && needsRenewal(tone)).length;
  const expired = expiries.filter((tone) => tone === "expired").length;
  const status = [
    soon > 0 && `${soon} ${soon === 1 ? "expires" : "expire"} soon`,
    expired > 0 && `${expired} expired`,
  ].filter(Boolean);

  function openForm(card?: DebitCard, more = false) {
    setEditing(card);
    setOpenMore(more);
    setFormKey((key) => key + 1);
    setFormOpen(true);
  }

  function handleSave(card: DebitCard) {
    actions.save("debitCards", card);
    setSelectedId(card.id);
    reveal.hide();
    setFormOpen(false);
    haptic("success");
    toast.success(editing ? "Card saved" : "Card added");
  }

  function handleDelete(deleting: DebitCard) {
    const index = cards.findIndex((card) => card.id === deleting.id);
    const next = cards[index + 1] ?? cards[index - 1];
    const undo = actions.remove("debitCards", deleting.id);
    if (selected?.id === deleting.id) setSelectedId(next?.id ?? "");
    toastWithUndo(`${nameOf(deleting, accounts)} deleted`, () => {
      undo();
      setSelectedId(deleting.id);
    });
  }

  const overlays = (
    <>
      <FormOverlay
        open={formOpen}
        onOpenChange={setFormOpen}
        title={editing ? `Edit ${nameOf(editing, accounts)}` : "Add debit card"}
        description={editing ? "Update the card, its linked account and extra details." : "Link it to an account and add the details printed on the card."}
        formId={DEBIT_CARD_FORM_ID}
        submitLabel={editing ? "Save changes" : "Add card"}
      >
        <RevealedForm key={`${editing?.id ?? "new"}-${formKey}`} collection="debitCards" id={editing?.id} label="card" onFailed={() => setFormOpen(false)}>
          {(saved) => <DebitCardForm card={saved} accounts={accounts} defaultAccountId={accountId} openMore={openMore} onSave={handleSave} />}
        </RevealedForm>
      </FormOverlay>
    </>
  );

  if (!selected) {
    return (
      <div className="space-y-4">
        <CardKindSwitch />
        <EmptyState
          icon={WalletCards}
          title="No debit cards yet"
          description="Add a debit card and link it to its bank account. Numbers stay masked until you reveal them."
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

  const selectedFace = faceOf(selected, accounts);

  return (
    <div className="space-y-4">
      <CardKindSwitch />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight md:text-lg">Your debit cards</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {plural(cards.length, "card")} · {status.length > 0 ? status.join(" · ") : "all valid"}
          </p>
        </div>
        <div className="flex gap-2">
          <CardViewSwitch
            value={view}
            count={cards.length}
            onChange={(next) => {
              reveal.hide();
              setView(next);
            }}
          />
          <Button className="max-md:hidden h-11 px-3 md:h-9" onClick={() => openForm()}>
            <Plus aria-hidden />
            Add card
          </Button>
        </div>
      </div>

      {view === "list" ? (
      <CardList
        items={cards}
        selectedId={selected.id}
        onSelect={setSelectedId}
        getId={(card) => card.id}
        label="Your debit cards"
        getRow={(card) => {
          const face = faceOf(card, accounts);
          const expiry = getCardExpiry(card.expiry);
          const ending = lastFour(card.number);
          return {
            leading: <BankMark bank={face.bank} bankName={face.bankName} size="sm" />,
            title: nameOf(card, accounts),
            meta: [face.bankName, ending && `•••• ${ending}`].filter(Boolean).join(" · "),
            value: expiry && <span className={expiry.tone === "valid" ? "text-muted-foreground" : expiryTextClass[expiry.tone]}>{expiry.tone === "valid" ? card.expiry : expiry.label}</span>,
          };
        }}
      />
      ) : (
      <FlipCard
        items={cards}
        selectedId={selected.id}
        onSelect={setSelectedId}
        reveal={reveal}
        getId={(card) => card.id}
        getLabel={(card) => `${nameOf(card, accounts)}, ${faceOf(card, accounts).bankName} card ending ${lastFour(card.number)}`}
        label="Your debit cards"
        noun="Card"
        renderFront={(card) => <PaymentCard card={faceOf(card, accounts)} />}
        renderBack={(card, revealed, flipBack) => <CardBack face={faceOf(card, accounts)} details={revealed} onFlipBack={flipBack} />}
        renderCaption={(card, isSelected) => {
          const account = byId(accounts, card.accountId);
          const expiry = getCardExpiry(card.expiry);
          return (
            <span className="mt-2.5 flex items-center justify-between gap-2 px-1 text-xs">
              <span className={cn("truncate font-medium", !isSelected && "text-muted-foreground")}>{nameOf(card, accounts)}</span>
              {expiry && expiry.tone !== "valid" ? (
                <span className={cn("shrink-0", expiryTextClass[expiry.tone])}>{expiry.label}</span>
              ) : (
                account && (
                  <span className="flex min-w-0 items-center gap-1 text-muted-foreground">
                    <Link2 className="size-3.5 shrink-0" aria-hidden />
                    <span className="truncate">{accountLabel(account)}</span>
                  </span>
                )
              )}
            </span>
          );
        }}
      />
      )}

      <DebitCardDetails
        key={selected.id}
        card={selected}
        face={selectedFace}
        name={nameOf(selected, accounts)}
        account={byId(accounts, selected.accountId)}
        onEdit={() => openForm(selected)}
        onAddMissing={() => openForm(selected, true)}
        onDelete={() => handleDelete(selected)}
      />
      {overlays}
    </div>
  );
}
