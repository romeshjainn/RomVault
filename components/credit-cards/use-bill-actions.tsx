"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { CardStatement, CreditCard } from "@/lib/types";
import { withOutstanding } from "@/lib/balances";
import {
  billAccounts,
  billDebitKey,
  isOpenStatement,
  markStatementPaid,
  outstandingAfterBill,
  outstandingAfterPayment,
  removeStatement,
  saveStatement,
  statementForDate,
  type CardBill,
  type StatementInput,
} from "@/lib/card-bills";
import { activeTransactions } from "@/lib/finance/history";
import { useFinance } from "@/lib/finance/use-finance";
import { haptic } from "@/lib/haptics";
import { accountLabel, byId } from "@/lib/selectors";
import { useVault } from "@/lib/vault-store";
import { toastWithUndo } from "@/components/common/undo-toast";
import { BillForm } from "@/components/credit-cards/bill-form";
import { PayBillForm, type PayBillInput } from "@/components/credit-cards/pay-bill-form";

export function useBillActions() {
  const { creditCards, bankAccounts, transactions, actions } = useVault();
  const finance = useFinance();
  const [target, setTarget] = useState<{ cardId: string; statementId?: string } | undefined>();
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);
  const [paying, setPaying] = useState<{ cardId: string; statementId: string } | undefined>();
  const [payOpen, setPayOpen] = useState(false);
  const card = byId(creditCards, target?.cardId);
  const statement = card?.statements?.find((entry) => entry.id === target?.statementId);
  const payingCard = byId(creditCards, paying?.cardId);
  const payingStatement = payingCard?.statements?.find((entry) => entry.id === paying?.statementId);

  function commit(before: CreditCard, next: CreditCard, message: string) {
    actions.save("creditCards", next);
    haptic("success");
    toast.success(message, { action: { label: "Undo", onClick: () => actions.save("creditCards", before) } });
  }

  function editBill(owner: CreditCard, entry?: CardStatement) {
    setTarget({ cardId: owner.id, statementId: entry?.id });
    setSession((value) => value + 1);
    setOpen(true);
  }

  function hasBankDebit(cardId: string, statementId: string) {
    const key = billDebitKey(cardId, statementId);
    return activeTransactions(transactions).some(({ idempotencyKey }) => idempotencyKey === key);
  }

  function markPaid(owner: CreditCard, entry?: CardStatement) {
    if (!entry || !isOpenStatement(entry) || billAccounts(bankAccounts).length === 0 || hasBankDebit(owner.id, entry.id)) {
      markPaidOnly(owner, entry);
      return;
    }
    setPaying({ cardId: owner.id, statementId: entry.id });
    setSession((value) => value + 1);
    setPayOpen(true);
  }

  async function handlePay(input: PayBillInput) {
    if (!payingCard || !payingStatement) return;
    const account = byId(bankAccounts, input.accountId);
    const result = await finance.payCardBill({ cardId: payingCard.id, statementId: payingStatement.id, ...input });
    if (!result.ok) {
      toast.error(result.reason);
      return;
    }
    setPayOpen(false);
    if (result.duplicate) toast.info("This bill is already marked as paid");
    else toastWithUndo(`${payingCard.nickname} marked as paid`, result.undo, account && `Paid from ${accountLabel(account)}`);
  }

  function handlePayWithoutAccount() {
    setPayOpen(false);
    if (payingCard && isOpenStatement(payingStatement)) markPaidOnly(payingCard, payingStatement);
  }

  function markPaidOnly(owner: CreditCard, entry?: CardStatement) {
    const current = byId(creditCards, owner.id) ?? owner;
    const next = entry
      ? withOutstanding(markStatementPaid(current, entry.id), outstandingAfterPayment(current, entry.amount, transactions))
      : withOutstanding(current, 0);
    commit(current, next, entry ? `${current.nickname} marked as paid` : `${current.nickname}: amount owed cleared`);
  }

  function handleSave(input: StatementInput) {
    if (!card) return;
    const previous = statement ?? statementForDate(card, input.statementDate);
    const saved = saveStatement(card, input, statement?.id);
    let outstanding = card.outstanding;
    if (!input.paid && !previous) outstanding = outstandingAfterBill(card, input.amount, input.statementDate);
    if (input.paid && isOpenStatement(previous)) outstanding = outstandingAfterPayment(card, input.amount, transactions);
    setOpen(false);
    commit(card, withOutstanding(saved, outstanding), `${card.nickname} bill saved`);
  }

  function handleRemove() {
    if (!card || !statement) return;
    setOpen(false);
    commit(card, removeStatement(card, statement.id), `${card.nickname} bill removed`);
  }

  function handleMarkPaid() {
    if (!card) return;
    setOpen(false);
    markPaid(card, statement);
  }

  const billForm = card && (
    <BillForm
      key={`bill-${session}`}
      open={open}
      onOpenChange={setOpen}
      card={card}
      statement={statement}
      onSave={handleSave}
      onRemove={statement ? handleRemove : undefined}
      onMarkPaid={!statement || isOpenStatement(statement) ? handleMarkPaid : undefined}
    />
  );

  const overlay = (
    <>
      {billForm}
      {payingCard && payingStatement && (
        <PayBillForm
          key={`pay-${session}`}
          open={payOpen}
          onOpenChange={setPayOpen}
          card={payingCard}
          statement={payingStatement}
          onPay={handlePay}
          onPayWithoutAccount={handlePayWithoutAccount}
        />
      )}
    </>
  );

  return {
    overlay,
    editBill,
    markPaid,
    onMarkPaid: (bill: CardBill) => markPaid(bill.card, bill.statement),
    onAddBill: (bill: CardBill) => editBill(bill.card),
  };
}
