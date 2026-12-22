import { cn } from "@/lib/utils";
import type { BankAccount, DebitCard } from "@/lib/types";
import { bankNameOf } from "@/lib/banks";
import { getCardExpiry, networkLabels, type CardFace } from "@/lib/cards";
import { expiryTextClass, lastFour } from "@/lib/format";
import { accountLabel } from "@/lib/selectors";
import { Badge } from "@/components/ui/badge";
import { BankMark } from "@/components/cards/bank-mark";
import { cardMenuActions } from "@/components/cards/card-actions";
import { CardControlsDetails } from "@/components/cards/card-controls-details";
import { customSection } from "@/components/cards/custom-section";
import { useCardNumberField } from "@/components/cards/use-card-number-field";
import { AccountDetail, AccountDetailHeader, EncryptedNote } from "@/components/finance/account-detail";
import { AddDetailsButton } from "@/components/finance/add-details-button";
import { FieldList, missingDetailsLabel, type FieldSpec } from "@/components/finance/field-list";
import { LinkedRow, LinkedRowMissing } from "@/components/finance/linked-row";
import { RelatedItemsSection } from "@/components/relations/related-items-section";

type DebitCardDetailsProps = {
  card: DebitCard;
  face: CardFace;
  name: string;
  account?: BankAccount;
  onEdit: () => void;
  onAddMissing: () => void;
  onDelete: () => void;
};

export function DebitCardDetails({ card, face, name, account, onEdit, onAddMissing, onDelete }: DebitCardDetailsProps) {
  const expiry = getCardExpiry(card.expiry);
  const ending = lastFour(card.number);
  const information: FieldSpec[] = [
    { id: "expiry", label: "Expiry", value: card.expiry, mono: true, optional: true },
    { id: "network", label: "Network", value: networkLabels[card.network], copyable: false, optional: true },
    { id: "tier", label: "Card type", value: card.tier, copyable: false, optional: true },
  ];
  const number = useCardNumberField("debitCards", card);
  const missingLabel = missingDetailsLabel([number, ...information]);

  return (
    <AccountDetail
      itemId={card.id}
      label="Card details"
      header={
        <AccountDetailHeader
          leading={<BankMark bank={face.bank} bankName={face.bankName} size="lg" />}
          title={name}
          badge={
            expiry &&
            expiry.tone !== "valid" && (
              <Badge variant="outline" className={cn("shrink-0", expiryTextClass[expiry.tone])}>
                {expiry.label}
              </Badge>
            )
          }
          subtitle={["Debit", card.network && networkLabels[card.network], ending && `•••• ${ending}`].filter(Boolean).join(" · ")}
          editLabel={`Edit ${name}`}
          onEdit={onEdit}
          menuLabel={`More actions for ${name}`}
          menuActions={cardMenuActions(face, name, onDelete)}
        />
      }
      sections={[
        {
          id: "overview",
          meta: account ? bankNameOf(account.bank, account.bankName) : undefined,
          children: (
            <div className="space-y-2">
              {account ? (
                <LinkedRow
                  href={`/bank-accounts?id=${account.id}`}
                  leading={<BankMark bank={account.bank} bankName={account.bankName} size="sm" />}
                  caption="Linked account"
                  title={bankNameOf(account.bank, account.bankName)}
                  meta={accountLabel(account)}
                />
              ) : (
                <LinkedRowMissing>Linked account was removed</LinkedRowMissing>
              )}
            </div>
          ),
        },
        {
          id: "information",
          title: "Card information",
          fields: [number],
          children: (
            <>
              <FieldList columns={2} fields={information} />
              {missingLabel && <AddDetailsButton label={missingLabel} onClick={onAddMissing} />}
            </>
          ),
        },
        customSection(card.customFields, onEdit),
        { id: "additional", title: "Controls and limits", children: <CardControlsDetails card={card} onAdd={onAddMissing} /> },
      ]}
      footer={
        <>
          <RelatedItemsSection hideImplicit={["bankAccounts"]} item={{ collection: "debitCards", id: card.id }} title="Related items" className="px-4 py-4 md:px-5" />
          <EncryptedNote />
        </>
      }
    />
  );
}
