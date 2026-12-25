"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Landmark, Plus } from "lucide-react";
import { toast } from "sonner";
import type { BankAccount } from "@/lib/types";
import { bankNameOf } from "@/lib/banks";
import { formatRelative, lastFour, plural } from "@/lib/format";
import { haptic } from "@/lib/haptics";
import { sumMoney } from "@/lib/money";
import { byId, cardsForAccount } from "@/lib/selectors";
import { copyText } from "@/lib/use-copy";
import { useSettled } from "@/lib/use-settled";
import { useVault, useTrackAccess } from "@/lib/vault-store";
import { Button } from "@/components/ui/button";
import { toastWithUndo } from "@/components/common/undo-toast";
import { EmptyState } from "@/components/common/empty-state";
import { useAccountReveal } from "@/components/finance/use-reveal-flip";
import { BankAccountCarousel } from "@/components/bank-accounts/bank-account-carousel";
import { BankAccountDetails } from "@/components/bank-accounts/bank-account-details";
import { BankAccountForm } from "@/components/bank-accounts/bank-account-form";
import { BankShareSheet } from "@/components/bank-accounts/bank-share-sheet";
import { CardList } from "@/components/finance/card-list";
import { CardViewSwitch, type CardView } from "@/components/finance/card-view-switch";
import { BankMark } from "@/components/cards/bank-mark";
import { Amount } from "@/components/money/amount";
import { useShowAmounts } from "@/components/money/use-show-amounts";
import { AmountsToggle } from "@/components/money/amounts-toggle";

type BankAccountsViewProps = { initialId?: string; startAdding?: boolean };

function detailsText(account: BankAccount) {
  return [
    account.holder && `Account holder: ${account.holder}`,
    account.accountNumber && `Account number: ${account.accountNumber}`,
    account.ifsc && `IFSC: ${account.ifsc}`,
    `Bank: ${bankNameOf(account.bank, account.bankName)}`,
    account.branch && `Branch: ${account.branch}`,
    `Account type: ${account.type}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function BankAccountsView({ initialId, startAdding = false }: BankAccountsViewProps) {
  const { bankAccounts, debitCards, creditCards, contacts, actions } = useVault();
  const router = useRouter();
  const [showBalances] = useShowAmounts();
  const reveal = useAccountReveal();
  const [view, setView] = useState<CardView>("cards");
  const [selectedId, setSelectedId] = useState(initialId ?? "");
  const [prevInitialId, setPrevInitialId] = useState(initialId);
  const [formOpen, setFormOpen] = useState(startAdding);
  const [formSession, setFormSession] = useState(0);
  const [prevStartAdding, setPrevStartAdding] = useState(startAdding);
  const [editing, setEditing] = useState<BankAccount | undefined>();
  const [openMore, setOpenMore] = useState(false);
  const [sharing, setSharing] = useState<BankAccount | undefined>();
  const [shareOpen, setShareOpen] = useState(false);

  if (initialId !== prevInitialId) {
    setPrevInitialId(initialId);
    if (initialId) setSelectedId(initialId);
  }
  if (startAdding !== prevStartAdding) {
    setPrevStartAdding(startAdding);
    if (startAdding) {
      setEditing(undefined);
      setOpenMore(false);
      setFormSession((session) => session + 1);
      setFormOpen(true);
    }
  }

  useEffect(() => {
    if (startAdding && !formOpen) router.replace("/bank-accounts", { scroll: false });
  }, [startAdding, formOpen, router]);

  const primary = bankAccounts.find((account) => account.primary) ?? bankAccounts[0];
  const selected = byId(bankAccounts, selectedId) ?? primary;
  const settledId = useSettled(selected?.id);
  useTrackAccess("bankAccounts", settledId === selected?.id ? settledId : undefined);
  const total = sumMoney(bankAccounts.map((account) => account.balance));
  const autopayFor = (id: string) => creditCards.filter((card) => card.autopayAccountId === id);

  function openForm(account?: BankAccount, more = false) {
    setEditing(account);
    setOpenMore(more);
    setFormSession((session) => session + 1);
    setFormOpen(true);
  }

  async function fullDetails(account: BankAccount) {
    const full = await actions.reveal("bankAccounts", account.id).catch(() => null);
    if (full) return detailsText(full);
    toast.error("Couldn't open the account details", { description: "Unlock your vault and try again." });
    return null;
  }

  async function copyDetails(account: BankAccount) {
    const text = await fullDetails(account);
    if (text) await copyText(text, "account details");
  }

  function makePrimary(account: BankAccount) {
    for (const item of bankAccounts) {
      const next = item.id === account.id;
      if (Boolean(item.primary) !== next) actions.save("bankAccounts", { ...item, primary: next });
    }
    toast.success(`${bankNameOf(account.bank, account.bankName)} is now your primary account`);
  }

  function handleSave(account: BankAccount) {
    const isNew = !byId(bankAccounts, account.id);
    actions.save("bankAccounts", isNew ? { ...account, primary: bankAccounts.length === 0 } : account);
    setSelectedId(account.id);
    reveal.hide();
    setFormOpen(false);
    haptic("success");
    if (isNew && startAdding && bankAccounts.length === 0) {
      toast.success("Bank account added", {
        action: { label: "Add debit card", onClick: () => router.push(`/debit-cards?new=1&account=${account.id}`) },
      });
      return;
    }
    toast.success(isNew ? "Bank account added" : "Bank account saved");
  }

  function requestDelete(account: BankAccount) {
    const cards = cardsForAccount({ debitCards }, account.id).length;
    const autopay = autopayFor(account.id).length;
    const undo = actions.remove("bankAccounts", account.id);
    reveal.hide();
    const description = [cards > 0 && `${plural(cards, "debit card")} deleted with it`, autopay > 0 && `Autopay turned off on ${plural(autopay, "credit card")}`]
      .filter(Boolean)
      .join(". ");
    toastWithUndo(`${account.nickname || `${bankNameOf(account.bank, account.bankName)} account`} deleted`, undo, description || undefined);
  }

  const form = (
    <>
      <BankAccountForm key={formSession} open={formOpen} onOpenChange={setFormOpen} account={editing} openMore={openMore} onSave={handleSave} />
      {sharing && <BankShareSheet open={shareOpen} onOpenChange={setShareOpen} account={sharing} />}
    </>
  );

  return (
    <>
      {!selected ? (
        <EmptyState
            icon={Landmark}
            title="No bank accounts yet"
            description="Add a bank and its balance to start. Number, IFSC and branch can come later, masked until you need them."
          >
            <Button className="h-11 px-4 md:h-9" onClick={() => openForm()}>
              <Plus aria-hidden />
              Add bank account
            </Button>
          </EmptyState>
      ) : (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight md:text-lg">Your accounts</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {plural(bankAccounts.length, "account")} · Total{" "}
            <Amount value={total} show={showBalances} className="font-medium text-foreground" />
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <CardViewSwitch
            value={view}
            count={bankAccounts.length}
            onChange={(next) => {
              reveal.hide();
              setView(next);
            }}
          />
          <AmountsToggle noun="balances" withLabel />
          <Button className="max-md:hidden h-11 px-3 md:h-9" onClick={() => openForm()}>
            <Plus aria-hidden />
            <span className="sr-only sm:not-sr-only">Add account</span>
          </Button>
        </div>
      </div>

      {view === "list" ? (
      <CardList
        items={bankAccounts}
        selectedId={selected.id}
        onSelect={setSelectedId}
        getId={(account) => account.id}
        label="Your bank accounts"
        getRow={(account) => {
          const bankName = bankNameOf(account.bank, account.bankName);
          const ending = lastFour(account.accountNumber);
          return {
            leading: <BankMark bank={account.bank} bankName={account.bankName} size="sm" />,
            title: account.nickname || bankName,
            meta: [bankName, ending && `•••• ${ending}`].filter(Boolean).join(" · "),
            value: account.balance === undefined ? undefined : (
              <>
                <Amount value={account.balance} show={showBalances} />
                {account.balanceUpdatedOn && <span className="block text-muted-foreground">Updated {formatRelative(account.balanceUpdatedOn)}</span>}
              </>
            ),
          };
        }}
      />
      ) : (
      <BankAccountCarousel
        accounts={bankAccounts}
        selectedId={selected.id}
        onSelect={setSelectedId}
        reveal={reveal}
        showBalance={showBalances}
        cardCountOf={(account) => cardsForAccount({ debitCards }, account.id).length + autopayFor(account.id).length}
      />
      )}

      <BankAccountDetails
        key={selected.id}
        account={selected}
        debitCards={cardsForAccount({ debitCards }, selected.id)}
        autopayCards={autopayFor(selected.id)}
        mobile={byId(contacts, selected.mobileId)}
        email={byId(contacts, selected.emailId)}
        showBalance={showBalances}
        onEdit={() => openForm(selected)}
        onCopy={() => copyDetails(selected)}
        onShare={() => {
          setSharing(selected);
          setShareOpen(true);
        }}
        onAddMissing={() => openForm(selected, true)}
        onMakePrimary={() => makePrimary(selected)}
        onDelete={() => requestDelete(selected)}
      />

    </div>
      )}
      {form}
    </>
  );
}
