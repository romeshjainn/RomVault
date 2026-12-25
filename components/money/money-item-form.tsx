"use client";

import { useState } from "react";
import { flushSync } from "react-dom";
import type { BankAccountType, BankId, Holding } from "@/lib/types";
import { withHoldingAmount } from "@/lib/balances";
import { BANK_TEXT_LIMITS, bankIds, banks } from "@/lib/banks";
import { CREDIT_LIMIT_MAX } from "@/lib/credit-cards";
import { newId, nowIso } from "@/lib/format";
import { CASH_ID, HOLDING_NAME_MAX, addKinds, type AddKind, type MoneySource } from "@/lib/money";
import { moneyToInput, parseMoney, validateLength, validateMoney } from "@/lib/validation";
import { useVault } from "@/lib/vault-store";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { BankMark } from "@/components/cards/bank-mark";
import { focusField } from "@/components/cards/focus-field";
import { FormField, inputClass, triggerClass } from "@/components/common/form-field";
import { FormOverlay, useUnsavedChanges } from "@/components/common/form-overlay";
import { MoneyInput } from "@/components/common/money-input";
import { BalanceHistory } from "@/components/money/balance-history";

type MoneyItemFormProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  holding?: Holding;
  kinds: AddKind[];
  onSave: (item: MoneySource) => void;
};

const FIELDS = ["bank", "bankName", "name", "amount", "limit", "invested"] as const;

type Field = (typeof FIELDS)[number];
type Errors = Partial<Record<Field, string | null>>;

const FORM_ID = "money-form";
const ACCOUNT_TYPES: BankAccountType[] = ["Savings", "Salary", "Current", "NRE", "NRO"];

function MoneyItemFields({ holding, kinds, onSave }: Pick<MoneyItemFormProps, "holding" | "kinds" | "onSave">) {
  const [kind, setKind] = useState<AddKind>(holding?.kind ?? kinds[0]);
  const ownerName = useVault().profile.name;
  const [bank, setBank] = useState<BankId | undefined>();
  const [accountType, setAccountType] = useState<BankAccountType>("Savings");
  const [draft, setDraft] = useState({
    bankName: "",
    name: holding?.name ?? "",
    amount: moneyToInput(holding?.amount),
    limit: "",
    invested: moneyToInput(holding?.invested),
  });
  const [errors, setErrors] = useState<Errors>({});
  useUnsavedChanges({ bank, accountType, draft });
  const meta = addKinds[kind];
  const isBank = kind === "bank";
  const isCard = kind === "credit-card";
  const isCash = kind === "cash";
  const isInvestment = kind === "mutual-fund" || kind === "stock";
  const needsBank = isBank || isCard;
  const nameMax = needsBank ? BANK_TEXT_LIMITS.nickname : HOLDING_NAME_MAX;

  function set(field: Exclude<Field, "bank">, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: null }));
  }

  function check(): Errors {
    return {
      bank: needsBank && !bank ? "Choose a bank" : null,
      bankName:
        needsBank && bank === "other"
          ? validateLength(draft.bankName, BANK_TEXT_LIMITS.bankName, { required: true, label: "the bank's name" })
          : null,
      name: isCash ? null : validateLength(draft.name, nameMax, { required: !needsBank, label: "a name" }),
      amount: validateMoney(draft.amount, { required: true, max: isCard ? CREDIT_LIMIT_MAX : undefined }),
      limit: isCard ? validateMoney(draft.limit, { max: CREDIT_LIMIT_MAX }) : null,
      invested: isInvestment ? validateMoney(draft.invested) : null,
    };
  }

  function handleBlur(event: React.FocusEvent<HTMLFormElement>) {
    const field = FIELDS.find((key) => event.target.id === `money-${key}`);
    if (field && event.target instanceof HTMLInputElement && event.target.value) setErrors((current) => ({ ...current, [field]: check()[field] }));
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = check();
    const first = FIELDS.find((field) => found[field]);
    const amount = parseMoney(draft.amount);
    if (first || amount === undefined) {
      flushSync(() => setErrors(found));
      focusField(`money-${first ?? "amount"}`);
      return;
    }
    const at = nowIso();
    const name = draft.name.trim();
    const bankName = bank === "other" ? draft.bankName.trim() : bank ? banks[bank].name : "";

    if (kind === "bank" && bank) {
      onSave({
        type: "bank",
        account: {
          id: newId("acc"),
          bank,
          bankName,
          nickname: name,
          type: accountType,
          holder: ownerName,
          accountNumber: "",
          ifsc: "",
          branch: "",
          balance: amount,
          balanceUpdatedOn: at,
          customFields: [],
        },
      });
    } else if (kind === "credit-card" && bank) {
      onSave({
        type: "card",
        card: {
          id: newId("cc"),
          nickname: name || `${bankName} credit card`,
          bank,
          bankName,
          holder: ownerName,
          number: "",
          expiry: "",
          tier: "",
          contactless: false,
          creditLimit: parseMoney(draft.limit) ?? 0,
          outstanding: amount,
          minimumDue: 0,
          autopay: false,
          balanceUpdatedOn: at,
          customFields: [],
        },
      });
    } else if (kind !== "bank" && kind !== "credit-card") {
      const invested = isInvestment ? parseMoney(draft.invested) : undefined;
      onSave({
        type: "holding",
        holding: holding
          ? { ...withHoldingAmount(holding, amount, at), name: isCash ? holding.name : name, invested }
          : {
              id: isCash ? CASH_ID : newId("hold"),
              kind,
              name: isCash ? "Cash" : name,
              amount,
              balanceUpdatedOn: at,
              ...(invested !== undefined && { invested }),
            },
      });
    }
  }

  return (
    <form id={FORM_ID} onSubmit={handleSubmit} onBlur={handleBlur} noValidate className="space-y-4">
      {!holding && kinds.length > 1 && (
        <div className="space-y-1.5">
          <Label id="money-kind-label" className="text-xs font-medium text-muted-foreground">
            Type
          </Label>
          <ToggleGroup
            type="single"
            variant="outline"
            value={kind}
            onValueChange={(value) => {
              if (!value) return;
              setKind(value as AddKind);
              setErrors({});
            }}
            aria-labelledby="money-kind-label"
            className="grid w-full grid-cols-2"
          >
            {kinds.map((option) => {
              const Icon = addKinds[option].icon;
              return (
                <ToggleGroupItem key={option} value={option} className="h-11 w-full gap-2 last:odd:col-span-2 md:h-9">
                  <Icon aria-hidden />
                  {addKinds[option].label}
                </ToggleGroupItem>
              );
            })}
          </ToggleGroup>
        </div>
      )}

      {needsBank && (
        <FormField id="money-bank" label="Bank" required error={errors.bank}>
          {(control) => (
            <Select
              value={bank ?? ""}
              onValueChange={(value) => {
                setBank(value as BankId);
                setErrors((current) => ({ ...current, bank: null, bankName: null }));
              }}
            >
              <SelectTrigger {...control} className={triggerClass}>
                <SelectValue placeholder="Choose a bank" />
              </SelectTrigger>
              <SelectContent>
                {bankIds.map((id) => (
                  <SelectItem key={id} value={id} className="min-h-11 md:min-h-8">
                    <BankMark bank={id} size="sm" className="size-5 rounded text-xs" />
                    {banks[id].name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FormField>
      )}
      {needsBank && bank === "other" && (
        <FormField id="money-bankName" label="Bank name" required error={errors.bankName}>
          {(control) => (
            <Input
              {...control}
              value={draft.bankName}
              onChange={(event) => set("bankName", event.target.value)}
              maxLength={BANK_TEXT_LIMITS.bankName}
              placeholder="Bank of Baroda"
              autoComplete="off"
              className={inputClass}
            />
          )}
        </FormField>
      )}
      {isBank && (
        <FormField id="money-type" label="Account type">
          {(control) => (
            <Select value={accountType} onValueChange={(value) => setAccountType(value as BankAccountType)}>
              <SelectTrigger {...control} className={triggerClass}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ACCOUNT_TYPES.map((type) => (
                  <SelectItem key={type} value={type} className="min-h-11 md:min-h-8">
                    {type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FormField>
      )}
      {!isCash && (
        <FormField
          id="money-name"
          label={isBank ? "Nickname" : isCard ? "Card name" : "Name"}
          required={!needsBank}
          optional={needsBank}
          error={errors.name}
        >
          {(control) => (
            <Input
              {...control}
              value={draft.name}
              onChange={(event) => set("name", event.target.value)}
              maxLength={nameMax}
              placeholder={meta.placeholder}
              autoComplete="off"
              className={inputClass}
            />
          )}
        </FormField>
      )}
      <FormField id="money-amount" label={meta.amountLabel} required error={errors.amount}>
        {(control) => <MoneyInput {...control} value={draft.amount} onValueChange={(value) => set("amount", value)} />}
      </FormField>
      {isCard && (
        <FormField id="money-limit" label="Total credit limit" optional error={errors.limit} hint="Available credit is worked out for you">
          {(control) => <MoneyInput {...control} value={draft.limit} onValueChange={(value) => set("limit", value)} />}
        </FormField>
      )}
      {isInvestment && (
        <FormField id="money-invested" label="Invested amount" optional error={errors.invested}>
          {(control) => <MoneyInput {...control} value={draft.invested} onValueChange={(value) => set("invested", value)} />}
        </FormField>
      )}
      {holding?.balanceHistory && holding.balanceHistory.length > 0 && (
        <section aria-labelledby="money-history" className="border-t pt-4">
          <h3 id="money-history" className="text-xs font-medium text-muted-foreground">
            Balance history
          </h3>
          <BalanceHistory history={holding.balanceHistory} show />
        </section>
      )}
    </form>
  );
}

export function MoneyItemForm({ open, onOpenChange, holding, kinds, onSave }: MoneyItemFormProps) {
  const only = holding?.kind ?? (kinds.length === 1 ? kinds[0] : undefined);

  return (
    <FormOverlay
      open={open}
      onOpenChange={onOpenChange}
      title={`${holding ? "Edit" : "Add"} ${only ? addKinds[only].label.toLowerCase() : "money"}`}
      formId={FORM_ID}
      submitLabel={holding ? "Save changes" : `Add ${only ? addKinds[only].label.toLowerCase() : "money"}`}
    >
      <MoneyItemFields holding={holding} kinds={kinds} onSave={onSave} />
    </FormOverlay>
  );
}
