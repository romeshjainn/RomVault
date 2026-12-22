"use client";

import { useState } from "react";
import { CircleCheck, Pencil, Plus, Repeat } from "lucide-react";
import { cn } from "@/lib/utils";
import type { BankAccount, CardStatement, CreditCard } from "@/lib/types";
import { endingOf, expiryTextClass, formatDate, formatShortDate } from "@/lib/format";
import { billToneClass, getCardBills, isAutopayCheck, isOpenBill, statementsOf } from "@/lib/card-bills";
import { useToday } from "@/lib/use-today";
import { creditCardFace, getCardExpiry, networkLabels } from "@/lib/cards";
import { amount, annualFeeLabel, nextDateForDay, ordinal } from "@/lib/credit-cards";
import { accountLabel } from "@/lib/selectors";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RelatedItemsSection } from "@/components/relations/related-items-section";
import { BankMark } from "@/components/cards/bank-mark";
import { cardMenuActions } from "@/components/cards/card-actions";
import { CardControlsDetails } from "@/components/cards/card-controls-details";
import { customSection } from "@/components/cards/custom-section";
import { DetailBlock } from "@/components/cards/detail-block";
import { useCardNumberField } from "@/components/cards/use-card-number-field";
import { cardDues, duesWord } from "@/components/credit-cards/card-dues";
import { CardUsage } from "@/components/credit-cards/card-usage";
import { AccountDetail, AccountDetailHeader, EncryptedNote } from "@/components/finance/account-detail";
import { AddDetailsButton } from "@/components/finance/add-details-button";
import { FieldList, missingDetailsLabel, type FieldSpec } from "@/components/finance/field-list";
import { BalanceHistory } from "@/components/money/balance-history";

type CreditCardDetailsProps = {
  card: CreditCard;
  autopayAccount?: BankAccount;
  showAmounts: boolean;
  onEdit: () => void;
  onAddMissing: (sections: string[]) => void;
  onMarkPaid: (statement?: CardStatement) => void;
  onEditBill: (statement?: CardStatement) => void;
  onDelete: () => void;
};

export function CreditCardDetails({ card, autopayAccount, showAmounts, onEdit, onAddMissing, onMarkPaid, onEditBill, onDelete }: CreditCardDetailsProps) {
  const today = useToday();
  const face = creditCardFace(card);
  const expiry = getCardExpiry(card.expiry);
  const bills = getCardBills(card, today);
  const dues = cardDues(card, today);
  const statements = statementsOf(card);
  const history = card.balanceHistory ?? [];
  const [notYet, setNotYet] = useState<readonly string[]>([]);
  const number = useCardNumberField("creditCards", card);
  const holder: FieldSpec = { id: "holder", label: "Cardholder name", value: card.holder, optional: true };
  const information: FieldSpec[] = [
    { id: "network", label: "Network", value: card.network && networkLabels[card.network], copyable: false, optional: true },
    { id: "tier", label: "Card type", value: card.tier, copyable: false, optional: true },
    { id: "expiry", label: "Expiry", value: card.expiry, mono: true, copyable: false, optional: true },
    {
      id: "statement",
      label: "Statement date",
      value: card.statementDay === undefined ? undefined : `${ordinal(card.statementDay)}, next ${formatShortDate(nextDateForDay(card.statementDay))}`,
      copyable: false,
      optional: true,
    },
    { id: "due", label: "Payment due", value: card.dueDay === undefined ? undefined : `${ordinal(card.dueDay)} of the month`, copyable: false, optional: true },
    { id: "fee", label: "Annual fee", value: annualFeeLabel(card.annualFee), copyable: false, optional: true },
  ];
  const missingLabel = missingDetailsLabel([number, holder, ...information]);

  return (
    <AccountDetail
      itemId={card.id}
      label={`${card.nickname} details`}
      header={
        <AccountDetailHeader
          leading={<BankMark bank={card.bank} bankName={card.bankName} size="lg" />}
          title={card.nickname}
          badge={
            expiry &&
            expiry.tone !== "valid" && (
              <Badge variant="outline" className={cn("shrink-0", expiryTextClass[expiry.tone])}>
                {expiry.label}
              </Badge>
            )
          }
          subtitle={[...new Set([face.bankName, card.network && networkLabels[card.network]])].filter(Boolean).join(" · ") + endingOf(card.number, " •••• ")}
          editLabel={`Edit ${card.nickname}`}
          onEdit={onEdit}
          menuLabel={`More actions for ${card.nickname}`}
          menuActions={cardMenuActions(face, card.nickname, onDelete)}
        />
      }
      sections={[
        {
          id: "overview",
          meta: dues.kind === "clear" ? "No dues" : <span className={cn("font-medium", billToneClass[dues.tone])}>{amount(dues.amount, showAmounts)} {duesWord(dues, dues.tone === "overdue")}</span>,
          children: (
            <div className="space-y-4">
              <ul className="space-y-4">
                {bills.map((bill) => {
                  const open = isOpenBill(bill);
                  const { statement } = bill;
                  const asks = isAutopayCheck(bill) && !notYet.includes(bill.key);
                  const primary = (open && statement) || (bill.tone === "idle" && card.outstanding > 0);
                  return (
                    <li key={bill.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                      <div className="min-w-0">
                        {open && (
                          <p className="font-mono text-2xl font-semibold tracking-tight tabular-nums">
                            {bill.amount === undefined ? <span className="font-sans text-sm font-medium text-muted-foreground">Bill amount not added</span> : amount(bill.amount, showAmounts)}
                          </p>
                        )}
                        <p className={cn("mt-0.5 flex items-center gap-1 text-sm font-medium", billToneClass[bill.tone])}>
                          {bill.tone === "autopay" && <Repeat className="size-3.5" aria-hidden />}
                          {bill.tone === "paid" && <CircleCheck className="size-3.5" aria-hidden />}
                          {isAutopayCheck(bill) ? (asks ? bill.label : `Autopay not confirmed, due ${formatShortDate(bill.dueDate!)}`) : bill.dueDate ? `${bill.label}, ${formatShortDate(bill.dueDate)}` : bill.label}
                        </p>
                        {bill.carried && <p className="mt-0.5 text-xs text-destructive">{formatShortDate(bill.carried.statementDate)} bill not paid</p>}
                      </div>
                      <div className={cn("flex flex-wrap gap-2", primary && "max-sm:w-full")}>
                        {open && statement && (
                          <Button className="h-11 px-3 max-sm:flex-1 md:h-9" onClick={() => onMarkPaid(statement)}>
                            <CircleCheck aria-hidden />
                            {asks ? "Yes, paid" : "Mark paid"}
                          </Button>
                        )}
                        {asks && (
                          <Button variant="ghost" className="h-11 px-3 md:h-9" onClick={() => setNotYet((current) => [...current, bill.key])}>
                            Not yet
                          </Button>
                        )}
                        {bill.tone === "idle" && card.outstanding > 0 && (
                          <Button variant="outline" className="h-11 px-3 max-sm:flex-1 md:h-9" onClick={() => onMarkPaid()}>
                            <CircleCheck aria-hidden />
                            Clear amount owed
                          </Button>
                        )}
                        <Button variant="ghost" className="h-11 px-3 text-muted-foreground hover:text-foreground md:h-9" onClick={() => onEditBill(statement)}>
                          {statement ? <Pencil aria-hidden /> : <Plus aria-hidden />}
                          {statement ? "Edit bill" : "Add bill"}
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {dues.lastDue && (
                <p className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-muted-foreground">Last payment due date</span>
                  <span className="font-medium">{formatDate(dues.lastDue)}</span>
                </p>
              )}
              {autopayAccount && (
                <p className="flex items-center gap-1.5 text-sm text-info">
                  <Repeat className="size-3.5 shrink-0" aria-hidden />
                  <span className="min-w-0">
                    Autopay from <span className="font-medium">{accountLabel(autopayAccount)}</span>
                    {card.dueDay !== undefined && ` on the ${ordinal(card.dueDay)}`}
                  </span>
                </p>
              )}
              <CardUsage card={card} show={showAmounts} />
            </div>
          ),
        },
        {
          id: "information",
          title: "Card information",
          fields: [number, holder],
          children: (
            <>
              <FieldList columns={2} fields={information} />
              {missingLabel && <AddDetailsButton label={missingLabel} onClick={() => onAddMissing(["card", "benefits"])} />}
            </>
          ),
        },
        customSection(card.customFields, onEdit),
        {
          id: "additional",
          title: "Additional details",
          children: (
            <div className="space-y-4">
              <DetailBlock title="Controls and limits">
                <CardControlsDetails card={card} onAdd={() => onAddMissing(["controls"])} />
              </DetailBlock>
              {statements.length > 0 && (
                <DetailBlock title="Bill history" meta={statements.length}>
                  <ul className="divide-y">
                    {statements.map((statement) => (
                      <li key={statement.id}>
                        <button
                          type="button"
                          onClick={() => onEditBill(statement)}
                          className="flex min-h-12 w-full items-center justify-between gap-3 rounded-sm py-2 text-left outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span className="sr-only">Edit bill</span>
                          <span className="min-w-0">
                            <span className="block text-sm font-medium">{formatDate(statement.statementDate)}</span>
                            <span className={cn("block text-xs", statement.paidOn ? "text-success" : "text-muted-foreground")}>
                              {statement.paidOn
                                ? `Paid ${formatShortDate(statement.paidOn)}`
                                : statement.amount > 0
                                  ? `Not paid, due ${formatShortDate(statement.dueDate)}`
                                  : "Nothing to pay"}
                            </span>
                          </span>
                          <span className="shrink-0 font-mono text-sm tabular-nums">{amount(statement.amount, showAmounts)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </DetailBlock>
              )}
              {history.length > 0 && (
                <DetailBlock title="Balance history" meta={history.length}>
                  <BalanceHistory history={history} show={showAmounts} />
                </DetailBlock>
              )}
              {card.notes && (
                <DetailBlock title="Notes">
                  <p className="text-sm whitespace-pre-line text-muted-foreground">{card.notes}</p>
                </DetailBlock>
              )}
            </div>
          ),
        },
      ]}
      footer={
        <>
          <RelatedItemsSection hideImplicit={["bankAccounts"]} item={{ collection: "creditCards", id: card.id }} title="Related items" className="px-4 py-4 md:px-5" />
          <EncryptedNote />
        </>
      }
    />
  );
}
