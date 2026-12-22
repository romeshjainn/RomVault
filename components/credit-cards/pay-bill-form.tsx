"use client";

import { useState } from "react";
import type { CardStatement, CreditCard } from "@/lib/types";
import { billAccounts, isAutopayCheck, suggestedBillAccount } from "@/lib/card-bills";
import type { SameAnswer } from "@/lib/finance/history";
import { likelyBillPayment } from "@/lib/finance/selectors";
import { daysUntil, formatDate, localDateIso, todayIso } from "@/lib/format";
import { accountLabel } from "@/lib/selectors";
import { validateDate } from "@/lib/validation/date";
import { useVault } from "@/lib/vault-store";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { focusField } from "@/components/cards/focus-field";
import { DatePicker } from "@/components/common/date-picker";
import { FormField, triggerClass } from "@/components/common/form-field";
import { FormOverlay, useUnsavedChanges } from "@/components/common/form-overlay";
import { Amount } from "@/components/money/amount";
import { useSamePayment } from "@/components/money/same-payment-field";
import { useShowAmounts } from "@/components/money/use-show-amounts";

const FORM_ID = "pay-bill-form";
const NO_ACCOUNT = "none";

export type PayBillInput = { accountId: string; on: string } & SameAnswer;

type PayBillFieldsProps = { card: CreditCard; statement: CardStatement; onPay: (input: PayBillInput) => void; onPayWithoutAccount: () => void };

function PayBillFields({ card, statement, onPay, onPayWithoutAccount }: PayBillFieldsProps) {
  const { bankAccounts, creditCards, transactions } = useVault();
  const [show] = useShowAmounts();
  const accounts = billAccounts(bankAccounts);
  const [initial] = useState(() => {
    const today = todayIso();
    const preferred = suggestedBillAccount(card, creditCards, bankAccounts);
    const message = likelyBillPayment(
      { transactions },
      { accountIds: accounts.map(({ id }) => id), preferred, amount: statement.amount, since: statement.statementDate, today }
    );
    if (message) return { accountId: message.target.id, on: localDateIso(new Date(message.at)) };
    const ranOnDueDate = isAutopayCheck({ card, statement, daysLeft: daysUntil(statement.dueDate, today) });
    return { accountId: preferred ?? NO_ACCOUNT, on: ranOnDueDate ? statement.dueDate : today };
  });
  const [accountId, setAccountId] = useState(initial.accountId);
  const [on, setOn] = useState(initial.on);
  const [error, setError] = useState<string | null>(null);
  useUnsavedChanges({ accountId, on });
  const adjusts = accountId !== NO_ACCOUNT;
  const samePayment = useSamePayment(adjusts ? [{ accountId, direction: "debit", amount: statement.amount, on, kind: "repay" }] : []);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!adjusts) {
      onPayWithoutAccount();
      return;
    }
    const found =
      validateDate(on, { required: true, label: "payment date", notInFuture: true }) ?? (on < statement.statementDate ? `The bill was generated on ${formatDate(statement.statementDate)}. Choose a later date` : null);
    if (found) {
      setError(found);
      focusField("pay-bill-on");
      return;
    }
    const answer = samePayment.check();
    if (answer) onPay({ accountId, on, ...answer });
  }

  return (
    <form id={FORM_ID} onSubmit={handleSubmit} noValidate className="space-y-4">
      <p className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-muted-foreground">Bill amount</span>
        <Amount value={statement.amount} show={show} className="font-semibold" />
      </p>
      <FormField id="pay-bill-account" label="Paid from" hint={adjusts ? "That account's balance goes down by the bill amount" : "Only the card is updated"}>
        {(control) => (
          <Select value={accountId} onValueChange={setAccountId}>
            <SelectTrigger {...control} className={triggerClass}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {accounts.map((account) => (
                <SelectItem key={account.id} value={account.id} className="min-h-11 md:min-h-8">
                  {accountLabel(account)}
                </SelectItem>
              ))}
              <SelectItem value={NO_ACCOUNT} className="min-h-11 md:min-h-8">
                Don&apos;t adjust a balance
              </SelectItem>
            </SelectContent>
          </Select>
        )}
      </FormField>
      {adjusts && (
        <FormField id="pay-bill-on" label="Paid on" required error={error}>
          {(control) => (
            <DatePicker
              {...control}
              value={on}
              max={todayIso()}
              onValueChange={(next) => {
                setOn(next);
                setError(null);
              }}
            />
          )}
        </FormField>
      )}
      {samePayment.fields}
    </form>
  );
}

type PayBillFormProps = PayBillFieldsProps & { open: boolean; onOpenChange: (open: boolean) => void };

export function PayBillForm({ open, onOpenChange, ...fields }: PayBillFormProps) {
  return (
    <FormOverlay open={open} onOpenChange={onOpenChange} title="Mark bill as paid" description={fields.card.nickname} formId={FORM_ID} submitLabel="Mark paid">
      <PayBillFields {...fields} />
    </FormOverlay>
  );
}
