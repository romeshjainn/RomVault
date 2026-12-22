"use client";

import { useId, useState } from "react";
import { flushSync } from "react-dom";
import { CreditCard as CardIcon, Gift, ListPlus, Repeat, SlidersHorizontal } from "lucide-react";
import type { BankId, CardNetwork, CreditCard, CustomField } from "@/lib/types";
import { BANK_TEXT_LIMITS, banks, bankIds } from "@/lib/banks";
import { cardTiers, detectNetwork, formatCardNumber, validateCardBasics, validateCustomFields } from "@/lib/cards";
import type { CardScan } from "@/lib/card-scan/parse";
import { withOutstanding } from "@/lib/balances";
import { newId, nowIso } from "@/lib/format";
import { accountLabel, byId } from "@/lib/selectors";
import { CREDIT_LIMIT_MAX, billingWarning, ordinal, suggestedDueDay } from "@/lib/credit-cards";
import { moneyToInput, parseMoney, validateCardPin, validateCvv, validateDayOfMonth, validateLength, validateMoney, validateNotes } from "@/lib/validation";
import { usePersonalDetails } from "@/lib/personal/context";
import { factsFor } from "@/lib/personal/details";
import { useVault } from "@/lib/vault-store";
import { Accordion } from "@/components/ui/accordion";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BankMark } from "@/components/cards/bank-mark";
import { CardBasicsFields, cardExpiryId, cardNumberId, type CardBasicsPatch } from "@/components/cards/card-basics-fields";
import { CardScanner } from "@/components/cards/card-scanner";
import { CardNetworkField, cardNetworkId } from "@/components/cards/card-network-field";
import { CardSecretFields, cardCvvId, cardPinId } from "@/components/cards/card-secret-fields";
import { CardControlsFields } from "@/components/cards/card-controls-fields";
import { cardLimitId, useCardLimits } from "@/components/cards/use-card-limits";
import { RevealedForm } from "@/components/cards/revealed-form";
import { focusCustomField, focusField } from "@/components/cards/focus-field";
import { CustomFieldsEditor } from "@/components/common/custom-fields-editor";
import { DetailAccordionSection } from "@/components/common/detail-accordion";
import { FormField, inputClass, triggerClass } from "@/components/common/form-field";
import { FormOverlay, useUnsavedChanges } from "@/components/common/form-overlay";
import { MoneyInput } from "@/components/common/money-input";
import { SegmentedControl, type SegmentOption } from "@/components/common/segmented-control";
import { PersonalSuggestions } from "@/components/personal/personal-suggestions";

type CreditCardFormSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  card?: CreditCard;
  openSections?: string[];
  onSave: (card: CreditCard) => void;
};

type Draft = Omit<
  CreditCard,
  "id" | "customFields" | "bank" | "network" | "creditLimit" | "outstanding" | "minimumDue" | "statementDay" | "dueDay" | "annualFee" | "cvv" | "pin"
> & {
  bank?: BankId;
  cvv: string;
  pin: string;
  network?: CardNetwork;
  creditLimit: string;
  outstanding: string;
  annualFee: string;
  statementDay?: number;
  dueDay?: number;
};

const ERROR_ORDER = [
  "bank",
  "nickname",
  "creditLimit",
  "outstanding",
  "number",
  "expiry",
  "cvv",
  "pin",
  "holder",
  "network",
  "tier",
  "statementDay",
  "dueDay",
  "annualFee",
  "customFields",
  "notes",
] as const;

type ErrorKey = (typeof ERROR_ORDER)[number];
type Errors = Partial<Record<ErrorKey, string>>;

const FORM_ID = "credit-card-form";
export const ADD_CARD_HINT = "The bank is enough to start. Add the rest any time.";
const balanceKinds: SegmentOption<"owe" | "surplus">[] = [
  { value: "owe", label: "I owe" },
  { value: "surplus", label: "I have a credit balance" },
];
const NO_AUTOPAY = "none";
const days = Array.from({ length: 31 }, (_, index) => index + 1);
const sectionOf: Partial<Record<ErrorKey, string>> = {
  holder: "card",
  network: "card",
  tier: "card",
  number: "card",
  expiry: "card",
  cvv: "card",
  pin: "card",
  annualFee: "benefits",
  customFields: "more",
  notes: "more",
};

type DayFieldProps = { id: string; label: string; value?: number; error?: string; hint?: string; onChange: (day: number) => void };

function DayField({ id, label, value, error, hint, onChange }: DayFieldProps) {
  return (
    <FormField id={id} label={label} optional error={error} hint={hint}>
      {(control) => (
        <Select value={value === undefined ? "" : String(value)} onValueChange={(day) => onChange(Number(day))}>
          <SelectTrigger {...control} className={triggerClass}>
            <SelectValue placeholder="Choose a day" />
          </SelectTrigger>
          <SelectContent className="max-h-72">
            {days.map((day) => (
              <SelectItem key={day} value={String(day)}>
                {ordinal(day)} of the month
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </FormField>
  );
}

function initialDraft(card: CreditCard | undefined, holder: string): Draft {
  if (card) {
    return {
      ...card,
      cvv: card.cvv ?? "",
      pin: card.pin ?? "",
      creditLimit: moneyToInput(card.creditLimit || undefined),
      outstanding: moneyToInput(Math.abs(card.outstanding)),
      annualFee: moneyToInput(card.annualFee),
    };
  }
  return {
    nickname: "",
    bankName: "",
    holder,
    number: "",
    expiry: "",
    cvv: "",
    pin: "",
    tier: "",
    contactless: true,
    autopay: false,
    creditLimit: "",
    outstanding: "",
    annualFee: "",
  };
}

function validate(draft: Draft, card: CreditCard | undefined, customFields: CustomField[]): Errors {
  const basics = validateCardBasics({ number: draft.number, expiry: draft.expiry }, card, undefined, false);
  const network = draft.network ?? detectNetwork(draft.number);
  const found: Record<ErrorKey, string | null | undefined> = {
    bank: draft.bank ? null : "Choose the issuing bank",
    nickname: validateLength(draft.nickname, 40),
    number: basics.number,
    expiry: basics.expiry,
    cvv: validateCvv(draft.cvv, network),
    pin: validateCardPin(draft.pin),
    creditLimit: validateMoney(draft.creditLimit, { max: CREDIT_LIMIT_MAX }),
    statementDay: validateDayOfMonth(draft.statementDay),
    dueDay: validateDayOfMonth(draft.dueDay),
    holder: validateLength(draft.holder, 120),
    network: network || !draft.number ? null : "Choose the card network",
    tier: validateLength(draft.tier, 40),
    outstanding: validateMoney(draft.outstanding, { max: CREDIT_LIMIT_MAX }),
    annualFee: validateMoney(draft.annualFee, { max: 1_000_000 }),
    customFields: validateCustomFields(customFields)?.message,
    notes: validateNotes(draft.notes ?? ""),
  };
  return Object.fromEntries(Object.entries(found).filter(([, message]) => message)) as Errors;
}

function CreditCardForm({ card, openSections = [], onSave }: Pick<CreditCardFormSheetProps, "card" | "openSections" | "onSave">) {
  const id = useId();
  const { profile, bankAccounts } = useVault();
  const details = usePersonalDetails();
  const [draft, setDraft] = useState<Draft>(() => initialDraft(card, profile.name));
  const [customFields, setCustomFields] = useState<CustomField[]>(card?.customFields ?? []);
  const [surplus, setSurplus] = useState(() => (card?.outstanding ?? 0) < 0);
  const [errors, setErrors] = useState<Errors>({});
  const [sections, setSections] = useState<string[]>(openSections);
  const cardLimits = useCardLimits(card);
  useUnsavedChanges({ draft, surplus, customFields, limits: cardLimits.limits });
  const autopayAccount = draft.autopay ? byId(bankAccounts, draft.autopayAccountId) : undefined;
  const owedInput = (amount: number | undefined) => (surplus && amount ? -amount : amount);

  const fieldIds: Record<ErrorKey, string> = {
    bank: `${id}-bank`,
    nickname: `${id}-nickname`,
    number: cardNumberId(id),
    expiry: cardExpiryId(id),
    cvv: cardCvvId(id),
    pin: cardPinId(id),
    creditLimit: `${id}-limit`,
    statementDay: `${id}-statement`,
    dueDay: `${id}-due`,
    holder: `${id}-holder`,
    network: cardNetworkId(id),
    tier: `${id}-tier`,
    outstanding: `${id}-outstanding`,
    annualFee: `${id}-fee`,
    customFields: `${id}-custom`,
    notes: `${id}-notes`,
  };

  function update(patch: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch)) delete next[key as ErrorKey];
      return next;
    });
  }

  function applyScan({ number, expiry, holder, bank, tier }: CardScan) {
    if (!number) return;
    setSections((current) => [...new Set([...current, "card"])]);
    update({
      number: formatCardNumber(number),
      network: detectNetwork(number) ?? undefined,
      ...(expiry && { expiry }),
      ...(holder && !draft.holder.trim() && { holder }),
      ...(bank && !draft.bank && { bank, bankName: banks[bank].name }),
      ...(tier && !draft.tier && { tier }),
    });
  }

  const warning = billingWarning({
    creditLimit: parseMoney(draft.creditLimit),
    outstanding: owedInput(parseMoney(draft.outstanding)),
    minimumDue: card?.minimumDue,
  });

  function handleBlur(event: React.FocusEvent<HTMLFormElement>) {
    const key = ERROR_ORDER.find((field) => fieldIds[field] === event.target.id);
    if (!key || !(event.target instanceof HTMLInputElement) || !event.target.value) return;
    const message = validate(draft, card, customFields)[key];
    setErrors((current) => ({ ...current, [key]: message }));
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = validate(draft, card, customFields);
    const first = ERROR_ORDER.find((key) => found[key]);
    const firstLimit = cardLimits.validateAll();
    if (first || firstLimit) {
      const open = [...ERROR_ORDER.flatMap((key) => (found[key] && sectionOf[key] ? [sectionOf[key]] : [])), ...(firstLimit ? ["controls"] : [])];
      flushSync(() => {
        setErrors(found);
        setSections((current) => [...new Set([...current, ...open])]);
      });
      const custom = first === "customFields" ? validateCustomFields(customFields) : null;
      if (custom) focusCustomField(fieldIds.customFields, custom);
      else focusField(first ? fieldIds[first] : cardLimitId(id, firstLimit!));
      return;
    }
    const { bank } = draft;
    if (!bank) return;
    const outstanding = owedInput(parseMoney(draft.outstanding)) ?? card?.outstanding ?? 0;
    const bankName = draft.bankName.trim() || banks[bank].name;

    const autopayAccountId = draft.autopay ? byId(bankAccounts, draft.autopayAccountId)?.id : undefined;
    const next: CreditCard = {
      ...card,
      ...draft,
      id: card?.id ?? newId("cc"),
      bank,
      bankName,
      network: draft.network ?? detectNetwork(draft.number) ?? undefined,
      number: draft.number.replace(/\D/g, ""),
      cvv: draft.cvv.trim() || undefined,
      pin: draft.pin.trim() || undefined,
      creditLimit: parseMoney(draft.creditLimit) ?? 0,
      outstanding: card?.outstanding ?? outstanding,
      balanceUpdatedOn: card ? card.balanceUpdatedOn : draft.outstanding ? nowIso() : undefined,
      minimumDue: card?.minimumDue ?? 0,
      ...cardLimits.parsed(),
      annualFee: parseMoney(draft.annualFee),
      nickname: draft.nickname.trim() || `${bankName} credit card`,
      holder: draft.holder.trim(),
      tier: draft.tier.trim(),
      notes: draft.notes?.trim() || undefined,
      autopay: Boolean(autopayAccountId),
      autopayAccountId,
      customFields: customFields
        .map((field) => ({ ...field, label: field.label.trim(), value: field.value.trim() }))
        .filter((field) => field.label),
    };
    onSave(withOutstanding(next, outstanding));
  }

  return (
    <form id={FORM_ID} onSubmit={handleSubmit} onBlur={handleBlur} noValidate className="space-y-5">
      {!card && <CardScanner onScan={applyScan} />}

      <div className="grid gap-4">
        <FormField id={fieldIds.bank} label="Issuing bank" required error={errors.bank}>
          {(control) => (
            <Select value={draft.bank ?? ""} onValueChange={(value) => update({ bank: value as BankId, bankName: value === "other" ? "" : banks[value as BankId].name })}>
              <SelectTrigger {...control} className={triggerClass}>
                <SelectValue placeholder="Choose a bank" />
              </SelectTrigger>
              <SelectContent>
                {bankIds.map((bank) => (
                  <SelectItem key={bank} value={bank}>
                    <BankMark bank={bank} size="sm" className="size-5 rounded text-xs" />
                    {banks[bank].name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FormField>

        {draft.bank === "other" && (
          <FormField id={`${id}-bank-name`} label="Bank name" optional>
            {(control) => (
              <Input
                {...control}
                value={draft.bankName}
                onChange={(event) => update({ bankName: event.target.value })}
                placeholder="e.g. Bank of Baroda"
                maxLength={BANK_TEXT_LIMITS.bankName}
                autoComplete="off"
                className={inputClass}
              />
            )}
          </FormField>
        )}

        <FormField id={fieldIds.nickname} label="Nickname" optional error={errors.nickname} hint="Shown in lists, e.g. Travel card">
          {(control) => (
            <Input
              {...control}
              value={draft.nickname}
              onChange={(event) => update({ nickname: event.target.value })}
              placeholder="Travel card"
              maxLength={60}
              autoComplete="off"
              className={inputClass}
            />
          )}
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id={fieldIds.creditLimit} label="Total credit limit" optional error={errors.creditLimit}>
            {(control) => (
              <MoneyInput {...control} value={draft.creditLimit} onValueChange={(creditLimit) => update({ creditLimit })} placeholder="5,00,000" />
            )}
          </FormField>
          <FormField id={fieldIds.outstanding} label={surplus ? "Credit balance on card" : "Amount you owe"} optional error={errors.outstanding}>
            {(control) => (
              <>
                <MoneyInput {...control} value={draft.outstanding} onValueChange={(outstanding) => update({ outstanding })} placeholder="0" />
                <SegmentedControl
                  label="Card balance"
                  value={surplus ? "surplus" : "owe"}
                  options={balanceKinds}
                  onValueChange={(kind) => setSurplus(kind === "surplus")}
                  className="flex w-full"
                />
              </>
            )}
          </FormField>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <DayField
            id={fieldIds.statementDay}
            label="Bill day"
            value={draft.statementDay}
            error={errors.statementDay}
            onChange={(statementDay) => update(draft.dueDay === undefined ? { statementDay, dueDay: suggestedDueDay(statementDay) } : { statementDay })}
          />
          <DayField
            id={fieldIds.dueDay}
            label="Payment due day"
            value={draft.dueDay}
            error={errors.dueDay}
            hint="Usually about 20 days after the bill day"
            onChange={(dueDay) => update({ dueDay })}
          />
        </div>
        {warning && (
          <p role="status" className="rounded-lg bg-warning/10 px-3 py-2 text-xs text-warning">
            {warning}
          </p>
        )}
      </div>

      <Accordion type="multiple" value={sections} onValueChange={setSections} className="rounded-xl border bg-card px-4">
        <DetailAccordionSection
          value="card"
          title="Card details"
          icon={CardIcon}
          meta={
            errors.number || errors.expiry || errors.cvv || errors.pin || errors.holder || errors.network || errors.tier
              ? "Needs attention"
              : "Number, expiry, CVV, PIN"
          }
        >
          <div className="space-y-4 pt-1">
            <CardBasicsFields
              idPrefix={id}
              number={draft.number}
              expiry={draft.expiry}
              required={false}
              errors={{ number: errors.number, expiry: errors.expiry }}
              onChange={(patch: CardBasicsPatch) => update(patch)}
            />
            <CardSecretFields
              idPrefix={id}
              cvv={draft.cvv}
              pin={draft.pin}
              network={draft.network ?? detectNetwork(draft.number) ?? undefined}
              cvvError={errors.cvv}
              pinError={errors.pin}
              onChange={update}
            />
            <FormField id={fieldIds.holder} label="Cardholder name" optional error={errors.holder}>
              {(control) => (
                <>
                  <Input
                    {...control}
                    value={draft.holder}
                    onChange={(event) => update({ holder: event.target.value })}
                    placeholder="As printed on the card"
                    autoComplete="cc-name"
                    maxLength={140}
                    className={inputClass}
                  />
                  <PersonalSuggestions facts={factsFor(details, "fullName")} value={draft.holder} onPick={(fact) => update({ holder: fact.value })} />
                </>
              )}
            </FormField>
            <CardNetworkField
              idPrefix={id}
              network={draft.network ?? detectNetwork(draft.number) ?? undefined}
              detected={Boolean(detectNetwork(draft.number)) && (draft.network ?? detectNetwork(draft.number)) === detectNetwork(draft.number)}
              optional
              networkError={errors.network}
              onChange={(network) => update({ network })}
            />
            <FormField id={fieldIds.tier} label="Card type" optional error={errors.tier}>
              {(control) => (
                <>
                  <Input
                    {...control}
                    value={draft.tier}
                    onChange={(event) => update({ tier: event.target.value })}
                    placeholder="e.g. Regalia Gold"
                    list={`${id}-tiers`}
                    maxLength={60}
                    className={inputClass}
                  />
                  <datalist id={`${id}-tiers`}>
                    {cardTiers.map((tier) => (
                      <option key={tier} value={tier} />
                    ))}
                  </datalist>
                </>
              )}
            </FormField>
          </div>
        </DetailAccordionSection>

        <DetailAccordionSection
          value="controls"
          title="Controls and limits"
          icon={SlidersHorizontal}
          meta={Object.values(cardLimits.errors).some(Boolean) ? "Needs attention" : "Transaction types, limits, UPI"}
        >
          <div className="pt-1">
            <CardControlsFields
              idPrefix={id}
              contactless={draft.contactless}
              controls={draft.controls}
              limits={cardLimits.limits}
              errors={cardLimits.errors}
              onContactlessChange={(contactless) => update({ contactless })}
              onControlsChange={(controls) => update({ controls })}
              onLimitChange={cardLimits.set}
              onLimitBlur={cardLimits.blur}
            />
          </div>
        </DetailAccordionSection>

        <DetailAccordionSection
          value="autopay"
          title="Autopay"
          icon={Repeat}
          meta={autopayAccount ? `From ${accountLabel(autopayAccount)}` : "Off"}
        >
          <div className="pt-1">
            <FormField
              id={`${id}-autopay`}
              label="Autopay from"
              optional
              hint={
                bankAccounts.length === 0
                  ? "Add a bank account first to set up autopay."
                  : "The account your bank debits the full bill from on the due date. You'll get one reminder to keep the balance ready."
              }
            >
              {(control) => (
                <Select
                  value={autopayAccount?.id ?? NO_AUTOPAY}
                  onValueChange={(value) => update(value === NO_AUTOPAY ? { autopay: false, autopayAccountId: undefined } : { autopay: true, autopayAccountId: value })}
                  disabled={bankAccounts.length === 0}
                >
                  <SelectTrigger {...control} className={triggerClass}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_AUTOPAY}>No autopay</SelectItem>
                    {bankAccounts.map((account) => (
                      <SelectItem key={account.id} value={account.id}>
                        <BankMark bank={account.bank} size="sm" className="size-5 rounded text-xs" />
                        <span className="font-mono tabular-nums">{accountLabel(account)}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </FormField>
          </div>
        </DetailAccordionSection>

        <DetailAccordionSection value="benefits" title="Benefits" icon={Gift}>
          <div className="grid gap-4 pt-1 sm:grid-cols-2">
            <FormField id={fieldIds.annualFee} label="Annual fee" optional error={errors.annualFee} hint="Enter 0 if it's lifetime free">
              {(control) => <MoneyInput {...control} value={draft.annualFee} onValueChange={(annualFee) => update({ annualFee })} placeholder="0" />}
            </FormField>
          </div>
        </DetailAccordionSection>

        <DetailAccordionSection value="more" title="Custom fields & notes" icon={ListPlus}>
          <div className="space-y-4 pt-1">
            <div id={fieldIds.customFields} className="space-y-1.5">
              <CustomFieldsEditor
                fields={customFields}
                onChange={(fields) => {
                  setCustomFields(fields);
                  setErrors((current) => ({ ...current, customFields: undefined }));
                }}
                invalid={Boolean(errors.customFields)}
                errorId="custom-fields-error"
              />
              {errors.customFields && (
                <p id="custom-fields-error" role="alert" className="text-xs text-destructive">
                  {errors.customFields}
                </p>
              )}
            </div>
            <FormField id={fieldIds.notes} label="Notes" optional error={errors.notes}>
              {(control) => (
                <Textarea
                  {...control}
                  value={draft.notes ?? ""}
                  onChange={(event) => update({ notes: event.target.value })}
                  placeholder="Fee waiver targets, which spends go on this card, lounge rules…"
                  className="min-h-24 text-base md:text-sm"
                />
              )}
            </FormField>
          </div>
        </DetailAccordionSection>
      </Accordion>
    </form>
  );
}

export function CreditCardFormSheet({ open, onOpenChange, card, openSections, onSave }: CreditCardFormSheetProps) {
  return (
    <FormOverlay
      open={open}
      onOpenChange={onOpenChange}
      title={card ? `Edit ${card.nickname}` : "Add credit card"}
      description={card ? "Update the card and its details." : ADD_CARD_HINT}
      formId={FORM_ID}
      submitLabel={card ? "Save changes" : "Add card"}
    >
      <RevealedForm key={card?.id ?? "new"} collection="creditCards" id={card?.id} label="card" onFailed={() => onOpenChange(false)}>
        {(saved) => <CreditCardForm card={saved} openSections={openSections} onSave={onSave} />}
      </RevealedForm>
    </FormOverlay>
  );
}
