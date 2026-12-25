"use client";

import { useCallback } from "react";
import Link from "next/link";
import { BadgeCheck, ChevronDown, ClipboardCopy, Plus, Share2, Trash2 } from "lucide-react";
import type { BankAccount, Contact, CreditCard, DebitCard } from "@/lib/types";
import { bankFace, bankNameOf, banks } from "@/lib/banks";
import { endingOf, formatDate, lastFour, plural } from "@/lib/format";
import { bankEntry, getBalanceTrend, trendChange } from "@/lib/money";
import { useToday } from "@/lib/use-today";
import { useVault } from "@/lib/vault-store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MaskedValue } from "@/components/common/masked-value";
import { BankMark } from "@/components/cards/bank-mark";
import { customSection } from "@/components/cards/custom-section";
import { DetailBlock } from "@/components/cards/detail-block";
import { AccountDetail, AccountDetailHeader, EncryptedNote } from "@/components/finance/account-detail";
import { AddDetailsButton } from "@/components/finance/add-details-button";
import { isFilled, missingDetailsLabel, type FieldSpec } from "@/components/finance/field-list";
import { Sparkline } from "@/components/finance/sparkline";
import { LinkedFace, LinkedRow, LinkedValue } from "@/components/finance/linked-row";
import { BalanceHistory } from "@/components/money/balance-history";
import { TransactionHistory } from "@/components/money/transaction-history";
import { EditableBalance } from "@/components/money/editable-balance";
import { RelatedItemsSection } from "@/components/relations/related-items-section";

type BankAccountDetailsProps = {
  account: BankAccount;
  debitCards: DebitCard[];
  autopayCards: CreditCard[];
  mobile?: Contact;
  email?: Contact;
  showBalance: boolean;
  onEdit: () => void;
  onCopy: () => void;
  onShare: () => void;
  onAddMissing: () => void;
  onMakePrimary: () => void;
  onDelete: () => void;
};

function contactNode(contact?: Contact) {
  return contact ? <LinkedValue href={`/emails-mobile?id=${contact.id}`}>{contact.value}</LinkedValue> : undefined;
}

export function BankAccountDetails({
  account,
  debitCards,
  autopayCards,
  mobile,
  email,
  showBalance,
  onEdit,
  onCopy,
  onShare,
  onAddMissing,
  onMakePrimary,
  onDelete,
}: BankAccountDetailsProps) {
  const bankName = bankNameOf(account.bank, account.bankName);
  const history = account.balanceHistory ?? [];
  const linkedCount = debitCards.length + autopayCards.length;
  const ending = lastFour(account.accountNumber);
  const { actions, transactions } = useVault();
  const revealNumber = useCallback(() => actions.reveal("bankAccounts", account.id).then((item) => item?.accountNumber ?? null), [actions, account.id]);
  const face = bankFace(account.bank, account.bankName);
  const today = useToday();
  const trend = getBalanceTrend([bankEntry(account)], today);
  const change = showBalance ? trendChange(trend, 30) : undefined;

  const information: FieldSpec[] = [
    {
      id: "number",
      label: "Account number",
      node: account.accountNumber ? <MaskedValue value={account.accountNumber} label="Account number" reveal={revealNumber} className="-mr-1.5" /> : undefined,
    },
    { id: "ifsc", label: "IFSC (branch code)", value: account.ifsc, mono: true },
    { id: "holder", label: "Account holder", value: account.holder },
    { id: "joint", label: "Joint holder", value: account.jointHolder, optional: true },
    { id: "upi", label: "UPI ID", value: account.upiId, mono: true, optional: true },
    { id: "customer", label: banks[account.bank].customerIdLabel, value: account.customerId, mono: true },
    { id: "mobile", label: "Registered mobile", node: contactNode(mobile) },
    { id: "email", label: "Registered email", node: contactNode(email) },
  ];

  const additional: FieldSpec[] = [
    { id: "branch", label: "Branch", value: account.branch },
    { id: "address", label: "Branch address", value: account.branchAddress },
    { id: "micr", label: "MICR (cheque code)", value: account.micr, mono: true },
    { id: "swift", label: "SWIFT / BIC", value: account.swift, mono: true },
    { id: "nominee", label: "Nominee", value: account.nominee, copyable: false },
    { id: "opened", label: "Opened on", value: account.openedOn && formatDate(account.openedOn), copyable: false },
  ];

  const missingLabel = missingDetailsLabel([...information, ...additional]);

  return (
    <AccountDetail
      itemId={account.id}
      label={`${bankName} account details`}
      header={
        <AccountDetailHeader
          leading={<BankMark bank={account.bank} bankName={account.bankName} size="lg" />}
          title={bankName}
          badge={
            account.primary && (
              <Badge variant="secondary" className="shrink-0">
                Primary
              </Badge>
            )
          }
          subtitle={[account.nickname, account.type, ending && `•••• ${ending}`].filter(Boolean).join(" · ")}
          editLabel="Edit account"
          onEdit={onEdit}
          menuActions={[
            { id: "copy", label: "Copy full details", icon: ClipboardCopy, onSelect: onCopy },
            { id: "share", label: "Share details", icon: Share2, onSelect: onShare },
            { id: "primary", label: "Make primary", icon: BadgeCheck, onSelect: onMakePrimary, hidden: Boolean(account.primary) },
            {
              id: "delete",
              label: debitCards.length > 0 ? `Delete account and ${plural(debitCards.length, "debit card")}` : "Delete account",
              icon: Trash2,
              onSelect: onDelete,
              destructive: true,
            },
          ]}
        />
      }
      sections={[
        {
          id: "overview",
          meta: ending ? `${bankName} •••• ${ending}` : bankName,
          children: (
            <div className="space-y-4">
              <EditableBalance entry={bankEntry(account)} label="Current balance" show={showBalance} />
              {change && (
                <div>
                  <Sparkline points={trend.map(({ value }, x) => ({ x, y: value }))} className="h-10 w-full" />
                  <p className="mt-1 text-xs text-muted-foreground">
                    {change.text && <span className="font-mono text-foreground tabular-nums">{change.text}</span>} {change.period}
                  </p>
                </div>
              )}
              <DetailBlock
                title="Linked cards"
                meta={
                  <span className="flex items-center gap-2">
                    {linkedCount > 0 && plural(linkedCount, "card")}
                    <Button asChild variant="ghost" size="sm" className="h-11 text-muted-foreground md:h-8">
                      <Link href={`/debit-cards?new=1&account=${account.id}`}>
                        <Plus aria-hidden />
                        Add debit card
                      </Link>
                    </Button>
                  </span>
                }
              >
                {linkedCount === 0 ? (
                  <p className="py-2 text-sm text-muted-foreground">No cards linked to this account yet.</p>
                ) : (
                  <ul className="space-y-1">
                    {debitCards.map((card) => (
                      <li key={card.id}>
                        <LinkedRow
                          href={`/debit-cards?id=${card.id}`}
                          leading={<LinkedFace tint={face} />}
                          title={card.nickname || `${bankName} debit card`}
                          meta={`Debit •••• ${lastFour(card.number)} · ${card.expiry}`}
                        />
                      </li>
                    ))}
                    {autopayCards.map((card) => (
                      <li key={card.id}>
                        <LinkedRow
                          href={`/credit-cards?id=${card.id}`}
                          leading={<LinkedFace tint={bankFace(card.bank, card.bankName)} />}
                          title={card.nickname || `${bankNameOf(card.bank, card.bankName)} credit card`}
                          meta={`Credit${endingOf(card.number, " •••• ")} · Autopay`}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </DetailBlock>
            </div>
          ),
        },
        { id: "information", title: "Account information", fields: information.filter(isFilled) },
        customSection(account.customFields, onEdit),
        {
          id: "additional",
          title: "Additional details",
          fields: additional.filter(isFilled),
          children:
            history.length > 0 || missingLabel ? (
              <>
                {history.length > 0 && (
                  <DetailBlock title="Balance history" meta={history.length}>
                    <BalanceHistory history={history} show={showBalance} />
                  </DetailBlock>
                )}
                {transactions.some((entry) => entry.target.id === account.id) && (
                  <details className="group">
                    <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border bg-card px-4 text-sm font-medium shadow-card outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                      Transactions
                      <ChevronDown className="size-4 text-muted-foreground group-open:rotate-180" aria-hidden />
                    </summary>
                    <div className="mt-2">
                      <TransactionHistory show={showBalance} targetId={account.id} />
                    </div>
                  </details>
                )}
                {missingLabel && <AddDetailsButton label={missingLabel} onClick={onAddMissing} />}
              </>
            ) : undefined,
        },
      ]}
      footer={
        <>
          <RelatedItemsSection
            hideImplicit={["debitCards", "creditCards"]}
            item={{ collection: "bankAccounts", id: account.id }}
            title="Related items"
            className="px-4 py-4 md:px-5"
          />
          <EncryptedNote />
        </>
      }
    />
  );
}
