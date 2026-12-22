"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CircleAlert, ClipboardList, FileBadge, Gauge, Leaf, ListPlus, ShieldCheck, Wrench, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CustomField, FuelType, Vehicle, VehicleType } from "@/lib/types";
import { formatNumber, newId, nowIso, todayIso } from "@/lib/format";
import {
  chassisNumberField,
  engineNumberField,
  formatRegistration,
  odometerField,
  parseOdometer,
  registrationField,
  validateCustomField,
  validateRegistration,
  type CustomFieldErrors,
  type InputAttrs,
} from "@/lib/validation";
import {
  formatMoneyText,
  formatNcb,
  fuelTypes,
  getSpecFields,
  getVehicleType,
  NCB_SLABS,
  normalizeVehicleCode,
  toneOrder,
  validateVehicleForm,
  rtoCodeFromPlate,
  vehicleFieldOrder,
  vehicleFieldSections,
  vehicleFormValues,
  vehicleTextLimits,
  vehicleTypes,
  type Renewal,
  type VehicleFieldName,
  type VehicleFormErrors,
  type VehicleFormSection,
  type VehicleFormValues,
} from "@/lib/vehicles";
import { usePersonalDetails } from "@/lib/personal/context";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CustomFieldsEditor } from "@/components/common/custom-fields-editor";
import { MoneyInput } from "@/components/common/money-input";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { DatePicker } from "@/components/common/date-picker";
import { FormField, inputClass, triggerClass } from "@/components/common/form-field";
import { useChangedSinceMount, useReportUnsaved } from "@/components/common/form-overlay";

type VehicleFormProps = {
  id: string;
  vehicle?: Vehicle;
  nextIndex?: number;
  focus?: Renewal["key"];
  onSave: (vehicle: Vehicle) => void;
};

type FieldProps = {
  formId: string;
  name: string;
  label: string;
  defaultValue?: string;
  type?: "text" | "date";
  mono?: boolean;
  half?: boolean;
  optional?: boolean;
  required?: boolean;
  hint?: string;
  error?: string;
  attrs?: InputAttrs;
  max?: string;
  onBlur?: (event: React.FocusEvent<HTMLInputElement>) => void;
  onDateChange?: () => void;
};

const textAttrs = (name: VehicleFieldName, extra: InputAttrs = {}): InputAttrs => ({
  autoComplete: "off",
  maxLength: vehicleTextLimits[name],
  ...extra,
});

function Field({ formId, name, label, defaultValue, type = "text", mono, half, optional, required, hint, error, attrs, max, onBlur, onDateChange }: FieldProps) {
  const id = `${formId}-${name}`;
  const [date, setDate] = useState(defaultValue ?? "");
  return (
    <FormField id={id} label={label} optional={optional} required={required} hint={hint} error={error} className={cn(!half && "sm:col-span-2")}>
      {(control) =>
        type === "date" ? (
          <>
            <DatePicker
              {...control}
              value={date}
              max={max}
              onValueChange={(next) => {
                setDate(next);
                onDateChange?.();
              }}
            />
            <input type="hidden" name={name} value={date} />
          </>
        ) : (
          <Input
            {...attrs}
            {...control}
            name={name}
            type={type}
            max={max}
            defaultValue={defaultValue}
            onBlur={onBlur}
            className={cn(inputClass, mono && "font-mono tabular-nums uppercase placeholder:normal-case")}
          />
        )
      }
    </FormField>
  );
}

const grid = "grid gap-4 sm:grid-cols-2";

function MoreSection({
  value,
  title,
  icon: Icon,
  invalid,
  children,
}: {
  value: VehicleFormSection;
  title: string;
  icon: LucideIcon;
  invalid?: boolean;
  children: React.ReactNode;
}) {
  return (
    <AccordionItem value={value}>
      <AccordionTrigger className="min-h-12 items-center py-3 hover:no-underline">
        <span className="flex min-w-0 flex-1 items-center gap-2.5">
          <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="truncate">{title}</span>
          {invalid && (
            <span className="ml-auto flex shrink-0 items-center gap-1 pr-2 text-xs font-normal text-destructive">
              <CircleAlert className="size-3.5" aria-hidden />
              Needs a fix
            </span>
          )}
        </span>
      </AccordionTrigger>
      <AccordionContent forceMount className="pb-4">
        {children}
      </AccordionContent>
    </AccordionItem>
  );
}

function blankVehicle(type: VehicleType, fuel: FuelType, nextIndex: number): Vehicle {
  return {
    id: newId("veh"),
    type,
    tone: toneOrder[nextIndex % toneOrder.length],
    nickname: "",
    make: "",
    model: "",
    variant: "",
    fuel,
    colour: "",
    registrationNumber: "",
    specs: {},
    registration: { rto: "", registeredOn: "", validTill: "", chassisNumber: "", engineNumber: "", vehicleClass: getVehicleType(type).vehicleClass },
    ownership: { owner: "", serial: "", purchasedOn: "", dealer: "" },
    insurance: { provider: "", policyNumber: "", plan: "", idv: "", premium: "", ncb: "", validTill: "" },
    service: { lastServiceOn: "", nextServiceOn: "", workshop: "" },
    customFields: [],
    documents: [],
    updatedAt: nowIso(),
  };
}

const NO_NCB = "none";

const renewalFields: Record<Renewal["key"], VehicleFieldName> = {
  insurance: "insuranceValidTill",
  puc: "pucValidTill",
  registration: "registrationValidTill",
  service: "nextServiceOn",
};

export function VehicleForm({ id, vehicle: v, nextIndex = 0, focus, onSave }: VehicleFormProps) {
  const fuelId = useId();
  const ncbId = `${id}-ncb`;
  const formRef = useRef<HTMLFormElement>(null);
  const { ownerName } = usePersonalDetails();
  const [original] = useState(() => (v ? vehicleFormValues(v) : { ...vehicleFormValues(v), owner: ownerName }));
  const [type, setType] = useState<VehicleType>(v?.type ?? "car");
  const [fuel, setFuel] = useState<FuelType>(v?.fuel ?? "Petrol");
  const [idv, setIdv] = useState(original.idv);
  const [premium, setPremium] = useState(original.premium);
  const [ncb, setNcb] = useState(original.ncb);
  const [customFields, setCustomFields] = useState<CustomField[]>(v?.customFields ?? []);
  const [errors, setErrors] = useState<VehicleFormErrors>({});
  const [customErrors, setCustomErrors] = useState<Record<string, CustomFieldErrors>>({});
  const [openSections, setOpenSections] = useState<string[]>(focus === "service" ? ["service"] : []);
  const [edited, setEdited] = useState(false);
  const pendingFocus = useRef(false);
  const changed = useChangedSinceMount({ type, fuel, idv, premium, ncb, customFields });
  useReportUnsaved(changed || edited);
  const specFields = getSpecFields(type, fuel);
  const electric = fuel === "Electric";
  const today = todayIso();

  useEffect(() => {
    if (!focus) return;
    const target = document.getElementById(`${id}-${renewalFields[focus]}`);
    target?.focus();
    target?.scrollIntoView?.({ block: "center" });
  }, [focus, id]);

  useEffect(() => {
    if (!pendingFocus.current) return;
    pendingFocus.current = false;
    const form = formRef.current;
    const invalid = form?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (invalid) {
      invalid.focus();
      return;
    }
    const index = customFields.findIndex((field) => customErrors[field.id]);
    if (index === -1) return;
    const part = customErrors[customFields[index].id].label ? "name" : "value";
    form?.querySelector<HTMLElement>(`[aria-label="Custom field ${index + 1} ${part}"]`)?.focus();
  });

  const errorCount = Object.keys(errors).length + Object.keys(customErrors).length;
  const sectionInvalid = (section: VehicleFormSection) =>
    section === "custom"
      ? Object.keys(customErrors).length > 0
      : Object.keys(errors).some((key) => (key.startsWith("spec.") ? "basics" : vehicleFieldSections[key as VehicleFieldName]) === section);

  function clearError(name: string) {
    if (errors[name as VehicleFieldName]) {
      setErrors((current) => {
        const next = { ...current };
        delete next[name as VehicleFieldName];
        return next;
      });
    }
  }

  function readValues(data: FormData): VehicleFormValues {
    const values = { ...original, specs: { ...original.specs } };
    for (const key of vehicleFieldOrder) {
      if (data.has(key)) values[key] = String(data.get(key) ?? "").trim();
    }
    values.idv = idv.trim();
    values.premium = premium.trim();
    values.ncb = ncb;
    for (const spec of specFields) {
      const key = `spec.${spec.key}`;
      if (data.has(key)) values.specs[spec.key] = String(data.get(key) ?? "").trim();
    }
    return values;
  }

  function handleBlur(event: React.FocusEvent<HTMLFormElement>) {
    const input: EventTarget = event.target;
    if (!(input instanceof HTMLInputElement) || !input.value.trim()) return;
    const name = input.name as VehicleFieldName;
    const found = validateVehicleForm(readValues(new FormData(event.currentTarget)), {
      original: v ? original : undefined,
      electric,
      today,
      specKeys: specFields.map((spec) => spec.key),
    })[name];
    if (found) setErrors((current) => ({ ...current, [name]: found }));
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = readValues(new FormData(event.currentTarget));
    const nextErrors = validateVehicleForm(values, { original: v ? original : undefined, electric, today, specKeys: specFields.map((spec) => spec.key) });
    const nextCustomErrors: Record<string, CustomFieldErrors> = {};
    for (const field of customFields) {
      const fieldErrors = validateCustomField(field);
      if (fieldErrors.label || fieldErrors.value) nextCustomErrors[field.id] = fieldErrors;
    }
    setErrors(nextErrors);
    setCustomErrors(nextCustomErrors);

    if (Object.keys(nextErrors).length > 0 || Object.keys(nextCustomErrors).length > 0) {
      const sections = new Set(openSections);
      for (const key of Object.keys(nextErrors)) {
        const section = key.startsWith("spec.") ? "basics" : vehicleFieldSections[key as VehicleFieldName];
        if (section !== "main") sections.add(section);
      }
      if (Object.keys(nextCustomErrors).length > 0) sections.add("custom");
      setOpenSections([...sections]);
      pendingFocus.current = true;
      return;
    }

    const base = v ?? blankVehicle(type, fuel, nextIndex);
    const specs = { ...base.specs };
    for (const spec of specFields) specs[spec.key] = values.specs[spec.key] ?? "";
    const money = (key: "idv" | "premium") => (values[key] === original[key] && v ? v.insurance[key] : values[key] ? formatMoneyText(values[key]) : "");
    const ncbText = !values.ncb ? "" : values.ncb === original.ncb && v ? v.insurance.ncb : formatNcb(values.ncb);

    onSave({
      ...base,
      type,
      fuel,
      nickname: values.nickname,
      make: values.make,
      model: values.model,
      variant: values.variant,
      year: values.year ? Number(values.year) : undefined,
      colour: values.colour,
      registrationNumber: normalizeVehicleCode("registrationNumber", values.registrationNumber, v?.registrationNumber),
      specs,
      registration: {
        rto: values.rto,
        registeredOn: values.registeredOn,
        validTill: values.registrationValidTill,
        chassisNumber: values.chassisNumber ? normalizeVehicleCode("chassisNumber", values.chassisNumber, v?.registration.chassisNumber) : "",
        engineNumber: values.engineNumber ? normalizeVehicleCode("engineNumber", values.engineNumber, v?.registration.engineNumber) : "",
        vehicleClass: type === base.type ? base.registration.vehicleClass : getVehicleType(type).vehicleClass,
      },
      ownership: {
        owner: values.owner,
        serial: values.serial,
        purchasedOn: values.purchasedOn,
        dealer: values.dealer,
        financer: values.financer || undefined,
      },
      insurance: {
        provider: values.insuranceProvider,
        policyNumber: values.policyNumber.toUpperCase(),
        plan: values.plan,
        idv: money("idv"),
        premium: money("premium"),
        ncb: ncbText,
        validTill: values.insuranceValidTill,
      },
      puc: electric
        ? v?.puc
        : {
            certificateNumber: values.pucNumber.toUpperCase(),
            centre: values.pucCentre,
            validTill: values.pucValidTill,
          },
      service: {
        odometerKm: parseOdometer(values.odometerKm),
        lastServiceOn: values.lastServiceOn,
        nextServiceOn: values.nextServiceOn,
        workshop: values.workshop,
      },
      customFields: customFields
        .filter((field) => field.label.trim())
        .map((field) => ({ ...field, label: field.label.trim(), value: field.value.trim() })),
      updatedAt: nowIso(),
    });
  }

  const field = (name: VehicleFieldName, props: Omit<FieldProps, "formId" | "name" | "error" | "defaultValue">) => (
    <Field
      formId={id}
      name={name}
      defaultValue={original[name]}
      error={errors[name]}
      onDateChange={() => {
        setEdited(true);
        clearError(name);
      }}
      {...props}
    />
  );

  const ncbOptions = [...NCB_SLABS, ...(original.ncb && !(NCB_SLABS as readonly string[]).includes(original.ncb) ? [original.ncb] : [])];
  const customErrorList = customFields.flatMap((item, index) => {
    const fieldErrors = customErrors[item.id];
    return fieldErrors ? [`Field ${index + 1}: ${fieldErrors.label ?? fieldErrors.value}`] : [];
  });

  return (
    <form
      ref={formRef}
      onBlur={handleBlur}
      id={id}
      onSubmit={handleSubmit}
      onInput={(event) => {
        setEdited(true);
        clearError((event.target as HTMLInputElement).name);
      }}
      noValidate
      className="space-y-5"
    >
      {errorCount > 0 && (
        <p role="alert" className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
          <CircleAlert className="size-4 shrink-0" aria-hidden />
          {errorCount === 1 ? "Fix the highlighted field to save." : `Fix the ${errorCount} highlighted fields to save.`}
        </p>
      )}

      <div className={grid}>
        <fieldset className="sm:col-span-2">
          <legend className="mb-1.5 text-xs font-medium text-muted-foreground">Type</legend>
          <div className="grid grid-cols-3 gap-2">
            {vehicleTypes.map((option) => {
              const Icon = option.icon;
              return (
                <label
                  key={option.id}
                  className="flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border bg-card text-xs font-medium text-muted-foreground transition-colors duration-150 hover:bg-accent/50 has-checked:border-primary/50 has-checked:bg-primary/5 has-checked:text-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring"
                >
                  <input
                    type="radio"
                    name="type"
                    value={option.id}
                    checked={type === option.id}
                    onChange={() => setType(option.id)}
                    className="sr-only"
                  />
                  <Icon className="size-5" aria-hidden />
                  {option.label}
                </label>
              );
            })}
          </div>
        </fieldset>

        {field("make", { label: "Make", required: true, half: true, attrs: textAttrs("make", { placeholder: "Hyundai", autoCapitalize: "words" }) })}
        {field("model", { label: "Model", required: true, half: true, attrs: textAttrs("model", { placeholder: "Creta", autoCapitalize: "words" }) })}
        {field("registrationNumber", {
          label: "Registration number",
          required: true,
          mono: true,
          half: true,
          hint: registrationField.hint,
          attrs: registrationField.input,
          onBlur: (event) => {
            const input = event.currentTarget;
            if (!input.value.trim() || validateRegistration(input.value)) return;
            input.value = formatRegistration(input.value);
            const rto = input.form?.elements.namedItem("rto");
            const code = rtoCodeFromPlate(input.value);
            if (code && rto instanceof HTMLInputElement && !rto.value.trim()) rto.value = code;
          },
        })}
        <FormField id={fuelId} label="Fuel">
          {(control) => (
          <Select name="fuel" value={fuel} onValueChange={(value) => setFuel(value as FuelType)}>
            <SelectTrigger {...control} className={triggerClass}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {fuelTypes.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          )}
        </FormField>
        {field("registrationValidTill", { label: "RC valid till", type: "date", half: true, optional: true })}
        {field("insuranceValidTill", { label: "Insurance valid till", type: "date", half: true, optional: true })}
        {electric ? (
          <p className="flex items-center gap-2 self-end rounded-lg bg-subtle px-3 py-2.5 text-xs text-muted-foreground">
            <Leaf className="size-4 shrink-0 text-success" aria-hidden />
            Electric vehicles don&apos;t need a PUC.
          </p>
        ) : (
          field("pucValidTill", { label: "PUC valid till", type: "date", half: true, optional: true })
        )}
      </div>

      <section aria-label="More details" className="space-y-2">
        <h3 className="text-sm font-semibold">More details</h3>
        <Accordion type="multiple" value={openSections} onValueChange={setOpenSections} className="rounded-xl border bg-card px-4">
          <MoreSection value="basics" title="Vehicle" icon={Gauge} invalid={sectionInvalid("basics")}>
            <div className={cn(grid, "pt-1")}>
              {field("nickname", { label: "Nickname", optional: true, attrs: textAttrs("nickname", { placeholder: "Family car" }) })}
              {field("variant", { label: "Variant", half: true, optional: true, attrs: textAttrs("variant", { placeholder: "SX(O) 1.5 Diesel AT" }) })}
              {field("year", {
                label: "Model year",
                half: true,
                optional: true,
                mono: true,
                attrs: { type: "text", inputMode: "numeric", autoComplete: "off", maxLength: 4, placeholder: String(Number(today.slice(0, 4))) },
              })}
              {field("colour", { label: "Colour", half: true, optional: true, attrs: textAttrs("colour", { placeholder: "Abyss Black" }) })}
              {specFields.map((spec) => (
                <Field
                  key={`${type}-${fuel}-${spec.key}`}
                  formId={id}
                  name={`spec.${spec.key}`}
                  label={spec.label}
                  defaultValue={v?.specs[spec.key]}
                  error={errors[`spec.${spec.key}`]}
                  attrs={{ placeholder: spec.placeholder, autoComplete: "off", maxLength: 60 }}
                  half={spec.half}
                  optional
                />
              ))}
            </div>
          </MoreSection>

          <MoreSection value="registration" title="Registration & ownership" icon={FileBadge} invalid={sectionInvalid("registration")}>
            <div className={cn(grid, "pt-1")}>
              {field("chassisNumber", { label: "Chassis number", mono: true, half: true, optional: true, hint: chassisNumberField.hint, attrs: chassisNumberField.input })}
              {field("engineNumber", { label: "Engine / motor number", mono: true, half: true, optional: true, hint: engineNumberField.hint, attrs: engineNumberField.input })}
              {field("owner", { label: "Registered owner", half: true, optional: true, attrs: textAttrs("owner", { placeholder: "As on RC", autoComplete: "name" }) })}
              {field("rto", { label: "Registering RTO", optional: true, attrs: textAttrs("rto", { placeholder: "RTO Thane (MH-04)" }) })}
              {field("registeredOn", { label: "Registered on", type: "date", half: true, optional: true, max: today })}
              {field("serial", { label: "Owner number", half: true, optional: true, attrs: textAttrs("serial", { placeholder: "1st owner" }) })}
              {field("purchasedOn", { label: "Purchased on", type: "date", half: true, optional: true, max: today })}
              {field("dealer", { label: "Dealer", half: true, optional: true, attrs: textAttrs("dealer", { placeholder: "Showroom, city" }) })}
              {field("financer", { label: "Vehicle loan (hypothecation)", optional: true, attrs: textAttrs("financer", { placeholder: "Bank and loan status" }) })}
            </div>
          </MoreSection>

          <MoreSection value="insurance" title="Insurance" icon={ShieldCheck} invalid={sectionInvalid("insurance")}>
            <div className={cn(grid, "pt-1")}>
              {field("insuranceProvider", { label: "Insurer", half: true, optional: true, attrs: textAttrs("insuranceProvider", { placeholder: "ICICI Lombard" }) })}
              {field("policyNumber", {
                label: "Insurance policy number",
                half: true,
                optional: true,
                mono: true,
                attrs: { type: "text", autoComplete: "off", autoCapitalize: "characters", autoCorrect: "off", spellCheck: false, maxLength: 48 },
              })}
              {field("plan", { label: "Plan", optional: true, attrs: textAttrs("plan", { placeholder: "Comprehensive + zero dep" }) })}
              <FormField id={ncbId} label="No-claim bonus" optional error={errors.ncb} hint="Discount earned for claim-free years" className="sm:col-span-2">
                {(control) => (
                  <Select
                    name="ncb"
                    value={ncb || NO_NCB}
                    onValueChange={(value) => {
                      setNcb(value === NO_NCB ? "" : value);
                      clearError("ncb");
                    }}
                  >
                    <SelectTrigger {...control} className={cn(triggerClass, "font-mono tabular-nums")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_NCB} className="font-sans">
                        Not added
                      </SelectItem>
                      {ncbOptions.map((slab) => (
                        <SelectItem key={slab} value={slab} className="font-mono tabular-nums">
                          {/^\d+$/.test(slab) ? formatNcb(slab) : slab}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>
              <FormField id={`${id}-idv`} label="Insured value (IDV)" optional error={errors.idv} hint="Printed on your policy">
                {(control) => <MoneyInput {...control} name="idv" value={idv} onValueChange={setIdv} placeholder="11,40,000" />}
              </FormField>
              <FormField id={`${id}-premium`} label="Premium" optional error={errors.premium} hint="Total paid for the year">
                {(control) => <MoneyInput {...control} name="premium" value={premium} onValueChange={setPremium} placeholder="24,860" />}
              </FormField>
            </div>
          </MoreSection>

          {!electric && (
            <MoreSection value="puc" title="PUC certificate" icon={ClipboardList} invalid={sectionInvalid("puc")}>
              <div className={cn(grid, "pt-1")}>
                {field("pucNumber", {
                  label: "Certificate number",
                  half: true,
                  optional: true,
                  mono: true,
                  attrs: { type: "text", autoComplete: "off", autoCapitalize: "characters", autoCorrect: "off", spellCheck: false, maxLength: 36 },
                })}
                {field("pucCentre", { label: "Testing centre", half: true, optional: true, attrs: textAttrs("pucCentre", { placeholder: "Centre name, area" }) })}
              </div>
            </MoreSection>
          )}

          <MoreSection value="service" title="Service" icon={Wrench} invalid={sectionInvalid("service")}>
            <div className={cn(grid, "pt-1")}>
              {field("odometerKm", {
                label: "Odometer",
                mono: true,
                optional: true,
                hint: odometerField.hint,
                attrs: odometerField.input,
                onBlur: (event) => {
                  const km = parseOdometer(event.currentTarget.value);
                  if (km !== undefined) event.currentTarget.value = formatNumber(km);
                },
              })}
              {field("lastServiceOn", { label: "Last service", type: "date", half: true, optional: true, max: today })}
              {field("nextServiceOn", { label: "Next service due", type: "date", half: true, optional: true })}
              {field("workshop", { label: "Workshop", optional: true, attrs: textAttrs("workshop", { placeholder: "Service centre, area" }) })}
            </div>
          </MoreSection>

          <MoreSection value="custom" title="Custom fields" icon={ListPlus} invalid={sectionInvalid("custom")}>
            <CustomFieldsEditor
              fields={customFields}
              onChange={(next) => {
                setCustomFields(next);
                if (Object.keys(customErrors).length > 0) setCustomErrors({});
              }}
              invalid={customErrorList.length > 0}
              errorId="custom-fields-error"
            />
            {customErrorList.length > 0 && (
              <ul id="custom-fields-error" className="mt-2 space-y-1 text-xs text-destructive">
                {customErrorList.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            )}
          </MoreSection>
        </Accordion>
      </section>
    </form>
  );
}
