"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarClock, CopyPlus, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { CustomField, DocumentFieldSpec, DocumentFile, DocumentTypeId, VaultDocument } from "@/lib/types";
import {
  DOCUMENT_LIMITS,
  REMINDER_OPTIONS,
  allDocumentSets,
  documentExpiryStatus,
  documentFieldInput,
  documentNumberRule,
  documentTypes,
  getDocumentType,
  titleFromFileName,
  type MissingPart,
  validateDocumentField,
} from "@/lib/document-types";
import { useReminderPermission } from "@/lib/reminders/use-reminder-permission";
import { EXPIRY_WINDOW_DAYS, expiryToneClass, newId, nowIso, plural, todayIso } from "@/lib/format";
import {
  isIsoDate,
  normalizeTags,
  validateCustomField,
  validateExpiryDate,
  validateIssueDate,
  validateLength,
  validateTags,
  validateTitle,
  type ValidationError,
} from "@/lib/validation";
import { usePersonalDetails } from "@/lib/personal/context";
import { documentFieldKey, documentNumberKey, documentPrefill, factsFor, isOwnerName, type PersonalFact } from "@/lib/personal/details";
import { useVault } from "@/lib/vault-store";
import { Accordion } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DatePicker } from "@/components/common/date-picker";
import { FormField, inputClass, triggerClass } from "@/components/common/form-field";
import { FormattedInput } from "@/components/common/formatted-input";
import { CustomFieldsEditor } from "@/components/common/custom-fields-editor";
import { DetailAccordionSection } from "@/components/common/detail-accordion";
import { useAttachmentActions } from "@/components/files/use-attachment-actions";
import { DISCARD_DESCRIPTION, useReportBusy, useUnsavedChanges } from "@/components/common/form-overlay";
import { DocumentLinksField } from "@/components/documents/document-links-field";
import { DocumentTagsInput } from "@/components/documents/document-tags-input";
import { FileDropzone } from "@/components/documents/file-dropzone";
import { useRelations } from "@/components/relations/use-relations";
import { PersonalSuggestions } from "@/components/personal/personal-suggestions";

export type DocumentTemplate = Pick<VaultDocument, "type" | "title" | "holder" | "issuer" | "values" | "customTypeLabel" | "set">;

export type DocumentSubmit = { linkedIds: string[]; addAnother: boolean };

type DocumentFormProps = {
  id: string;
  document?: VaultDocument;
  holder: string;
  tagSuggestions?: string[];
  template?: DocumentTemplate;
  focus?: MissingPart;
  onSubmit: (document: VaultDocument, options: DocumentSubmit) => void;
};

type Errors = Record<string, ValidationError | undefined>;

const DEFAULT_REMINDER = "default";
const numberClass = "h-12 font-mono text-base tracking-wider tabular-nums md:h-10";

const MORE_KEYS = ["holder", "issuer", "issuedOn", "tags", "set"];

export function DocumentForm({ id, document, holder, tagSuggestions = [], template, focus, onSubmit }: DocumentFormProps) {
  const details = usePersonalDetails();
  const { documents } = useVault();
  const { related } = useRelations(document ? { collection: "documents", id: document.id } : null);
  const start = document ?? template;
  const [prefilled, setPrefilled] = useState<Record<string, PersonalFact>>({});
  const [typeId, setTypeId] = useState<DocumentTypeId | undefined>(start?.type);
  const [title, setTitle] = useState(start?.title ?? "");
  const [customTypeLabel, setCustomTypeLabel] = useState(start?.customTypeLabel ?? "");
  const [holderName, setHolderName] = useState(start?.holder ?? holder);
  const [number, setNumber] = useState(document?.number ?? "");
  const [issuer, setIssuer] = useState(start?.issuer ?? "");
  const [issuedOn, setIssuedOn] = useState(document?.issuedOn ?? "");
  const [expiresOn, setExpiresOn] = useState(document?.expiresOn ?? "");
  const { supported: notifies } = useReminderPermission();
  const [reminder, setReminder] = useState(
    typeof document?.reminderDays === "number" ? String(document.reminderDays) : DEFAULT_REMINDER
  );
  const [values, setValues] = useState<Record<string, string>>(start?.values ?? {});
  const [customFields, setCustomFields] = useState<CustomField[]>(document?.customFields ?? []);
  const [files, setFiles] = useState<DocumentFile[]>(document?.files ?? []);
  const [set, setSet] = useState(start?.set ?? "");
  const [linkedIds, setLinkedIds] = useState<string[]>(() =>
    related.filter((entry) => entry.linked && entry.ref.collection === "documents").map((entry) => entry.ref.id)
  );
  const [tags, setTags] = useState<string[]>(document?.tags ?? []);
  const [uploading, setUploading] = useState(false);
  useReportBusy(uploading ? "Uploading…" : null);
  const [errors, setErrors] = useState<Errors>({});
  const [sections, setSections] = useState<string[]>(() => (set || linkedIds.length > 0 || focus?.startsWith("field:") ? ["more"] : []));
  const [fileTitle, setFileTitle] = useState("");
  const [focusTick, setFocusTick] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const addAnotherRef = useRef(false);

  const { remove } = useAttachmentActions();
  const removeRef = useRef(remove);
  const filesRef = useRef(files);
  const submittedRef = useRef(false);
  const [originalFileIds] = useState(() => new Set((document?.files ?? []).map((file) => file.id)));

  const unsavedFiles = files.filter((file) => !originalFileIds.has(file.id)).length;
  useUnsavedChanges(
    { typeId, title, customTypeLabel, holderName, number, issuer, issuedOn, expiresOn, reminder, values, customFields, files, tags, set, linkedIds, uploading },
    unsavedFiles > 0 || uploading
      ? `${DISCARD_DESCRIPTION} Files you uploaded here will be deleted from your vault.`
      : DISCARD_DESCRIPTION
  );

  useEffect(() => {
    if (template) formRef.current?.scrollIntoView?.({ block: "start" });
  }, [template]);

  useEffect(() => {
    if (!focus) return;
    const target =
      focus === "file"
        ? formRef.current?.querySelector<HTMLElement>("[data-slot=document-files] :is(button, input:not([tabindex='-1']))")
        : globalThis.document.getElementById(`${id}-${focus === "expiry" ? "expires" : focus.replace("field:", "")}`);
    target?.focus();
    target?.scrollIntoView?.({ block: "center" });
  }, [focus, id]);

  useEffect(() => {
    removeRef.current = remove;
    filesRef.current = files;
  });

  useEffect(
    () => () => {
      if (submittedRef.current) return;
      const unsaved = filesRef.current.filter((file) => !originalFileIds.has(file.id));
      if (unsaved.length === 0) return;
      for (const file of unsaved) void removeRef.current(file).catch(() => undefined);
      toast(`Discarded ${plural(unsaved.length, "unsaved file")}`);
    },
    [originalFileIds]
  );

  useEffect(() => {
    if (focusTick === 0) return;
    const form = formRef.current;
    if (!form) return;
    const target = form.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid-anchor]');
    if (!target) return;
    const label = target.dataset.focusLabel;
    const input = label ? form.querySelector<HTMLElement>(`[aria-label="${label}"]`) : null;
    (input ?? target).focus();
    (input ?? target).scrollIntoView?.({ block: "center" });
  }, [focusTick]);

  const config = getDocumentType(typeId ?? "custom");
  const isCustom = config.id === "custom";
  const rule = documentNumberRule(config.id);
  const forOwner = isOwnerName(details, holderName);
  const numberChanged = !document || number.trim() !== document.number.trim() || document.type !== typeId;
  const showExpiry = config.expires || Boolean(expiresOn);
  const reminderDays = reminder === DEFAULT_REMINDER ? undefined : Number(reminder);
  const status = documentExpiryStatus({ expiresOn: isIsoDate(expiresOn) ? expiresOn : undefined, reminderDays });
  const onBusyChange = useCallback((busy: boolean) => setUploading(busy), []);

  function clearError(key: string) {
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }));
  }

  function refill(type: DocumentTypeId | undefined, name: string) {
    if (document) return;
    const kept = Object.fromEntries(Object.entries(values).filter(([key, value]) => value !== prefilled[key]?.value));
    const facts = type ? documentPrefill(details, type, name) : {};
    const next = Object.fromEntries(Object.entries(facts).filter(([key]) => !kept[key]?.trim()));
    setValues({ ...kept, ...Object.fromEntries(Object.entries(next).map(([key, fact]) => [key, fact.value])) });
    setPrefilled(next);
  }

  function changeHolder(name: string) {
    if (isOwnerName(details, name) !== forOwner) refill(typeId, name);
    setHolderName(name);
    clearError("holder");
  }

  function changeFiles(next: DocumentFile[]) {
    const suggestion = next.length > files.length ? titleFromFileName(next[next.length - 1].name) : "";
    if (suggestion && !title.trim()) {
      setTitle(suggestion);
      setFileTitle(suggestion);
      clearError("title");
    }
    setFiles(next);
    clearError("files");
  }

  function checkField(key: string, value: string) {
    if (value.trim()) setErrors((current) => ({ ...current, [key]: validate()[key] }));
  }

  function changeType(next: DocumentTypeId) {
    const previous = typeId ? getDocumentType(typeId).label : "";
    if (!title.trim() || title === previous || title === fileTitle) {
      setTitle(next === "custom" ? fileTitle : getDocumentType(next).label);
      clearError("title");
    }
    setTypeId(next);
    refill(next, holderName);
    setNumber((current) => documentNumberRule(next).format(current));
    setErrors((current) => ({ ...current, type: undefined, number: undefined }));
  }

  function setValue(key: string, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
    clearError(`field:${key}`);
  }

  function validate(): Errors {
    const next: Errors = {
      type: typeId ? null : "Choose what kind of document this is",
      title: validateTitle(title),
      customTypeLabel: isCustom ? validateLength(customTypeLabel, DOCUMENT_LIMITS.customTypeLabel) : null,
      number: config.numberRequired && !number.trim() ? `Enter the ${config.numberLabel.toLowerCase()}` : numberChanged ? rule.validate(number) : null,
      holder: validateLength(holderName, DOCUMENT_LIMITS.holder),
      issuer: validateLength(issuer, DOCUMENT_LIMITS.issuer),
      issuedOn: validateIssueDate(issuedOn),
      expiresOn: validateExpiryDate(expiresOn, { issuedOn: issuedOn || undefined }),
      tags: validateTags(tags),
      set: validateLength(set, DOCUMENT_LIMITS.set),
      files: uploading ? "Wait for uploads to finish, or cancel them" : null,
    };
    for (const field of config.fields) next[`field:${field.key}`] = validateDocumentField(field, values[field.key] ?? "");
    customFields.forEach((field) => {
      const problem = validateCustomField(field);
      next[`custom:${field.id}:name`] = problem.label ?? null;
      next[`custom:${field.id}:value`] = problem.value ?? null;
    });
    return next;
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const addAnother = addAnotherRef.current;
    addAnotherRef.current = false;
    const next = validate();
    const failed = Object.entries(next).filter(([, message]) => message);
    setErrors(next);
    if (!typeId || failed.length > 0) {
      const open = new Set(sections);
      for (const [key] of failed) {
        if (MORE_KEYS.includes(key) || key.startsWith("field:") || key.startsWith("custom:")) open.add("more");
      }
      setSections([...open]);
      setFocusTick((tick) => tick + 1);
      return;
    }

    const cleanValues = Object.fromEntries(
      Object.entries(values)
        .map(([key, value]) => [key, value.trim()] as const)
        .filter(([, value]) => value)
    );
    const cleanTags = normalizeTags(tags);
    submittedRef.current = true;
    onSubmit(
      {
        ...document,
        id: document?.id ?? newId("doc"),
        type: typeId,
        title: title.trim(),
        customTypeLabel: isCustom && customTypeLabel.trim() ? customTypeLabel.trim() : undefined,
        holder: holderName.trim(),
        number: numberChanged ? rule.normalize(number) : (document?.number ?? ""),
        issuer: issuer.trim(),
        issuedOn: issuedOn || undefined,
        expiresOn: expiresOn || undefined,
        reminderDays: expiresOn ? reminderDays : undefined,
        values: cleanValues,
        customFields: customFields
          .filter((field) => field.label.trim())
          .map((field) => ({ ...field, label: field.label.trim(), value: field.value.trim() })),
        files,
        tags: cleanTags.length > 0 ? cleanTags : undefined,
        set: set.trim() || undefined,
        updatedAt: nowIso(),
      },
      { linkedIds, addAnother }
    );
  }

  function renderField(field: DocumentFieldSpec) {
    const fieldId = `${id}-${field.key}`;
    const value = values[field.key] ?? "";
    const error = errors[`field:${field.key}`];
    const fact = prefilled[field.key];
    const hint = fact && fact.value === value ? `From ${fact.source}` : undefined;
    const suggestions = forOwner ? factsFor(details, documentFieldKey(config.id, field.key)) : [];

    return (
      <FormField key={field.key} id={fieldId} label={field.label} optional hint={hint} error={error} className={cn(!field.half && "sm:col-span-2")}>
        {(control) => (
          <>
            {field.type === "select" ? (
              <Select value={value} onValueChange={(next) => setValue(field.key, next)}>
                <SelectTrigger {...control} className={triggerClass}>
                  <SelectValue placeholder="Select" />
                </SelectTrigger>
                <SelectContent>
                  {field.options?.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : field.type === "date" ? (
              <DatePicker
                {...control}
                value={value}
                max={field.key === "dob" ? todayIso() : undefined}
                onValueChange={(next) => setValue(field.key, next)}
              />
            ) : (
              <Input
                {...control}
                {...documentFieldInput(field)}
                value={value}
                onBlur={() => checkField(`field:${field.key}`, value)}
                onChange={(event) => setValue(field.key, event.target.value)}
                className={cn(inputClass, (field.mono || field.type === "tel") && "font-mono tabular-nums")}
              />
            )}
            <PersonalSuggestions facts={suggestions} value={value} onPick={(fact) => setValue(field.key, fact.value)} />
          </>
        )}
      </FormField>
    );
  }

  const customErrors = customFields.flatMap((field, index) =>
    (["name", "value"] as const).flatMap((part) => {
      const message = errors[`custom:${field.id}:${part}`];
      return message ? [{ key: `${field.id}-${part}`, label: `Custom field ${index + 1} ${part}`, index, message }] : [];
    })
  );

  return (
    <form ref={formRef} id={id} onSubmit={submit} noValidate className="space-y-5">
      <div className="space-y-2" data-slot="document-files">
        <FileDropzone files={files} onChange={changeFiles} onBusyChange={onBusyChange} />
        {errors.files && (
          <p data-invalid-anchor tabIndex={-1} role="alert" className="text-xs text-destructive outline-none">
            {errors.files}
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id={`${id}-type`} label="Type" required error={errors.type} className="sm:col-span-2">
          {(control) => (
            <Select value={typeId ?? ""} onValueChange={(next) => changeType(next as DocumentTypeId)}>
              <SelectTrigger {...control} className={triggerClass}>
                <SelectValue placeholder="Choose a document type" />
              </SelectTrigger>
              <SelectContent>
                {documentTypes.map((type) => (
                  <SelectItem key={type.id} value={type.id}>
                    <type.icon className={type.tint} aria-hidden />
                    {type.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FormField>

        {isCustom && typeId && (
          <FormField
            id={`${id}-custom-type`}
            label="Kind of document"
            optional
            hint="Shown instead of “Other”, like Insurance policy or Rent agreement."
            error={errors.customTypeLabel}
            className="sm:col-span-2"
          >
            {(control) => (
              <Input
                {...control}
                value={customTypeLabel}
                onBlur={() => checkField("customTypeLabel", customTypeLabel)}
                onChange={(event) => {
                  setCustomTypeLabel(event.target.value);
                  clearError("customTypeLabel");
                }}
                placeholder="e.g. Rent agreement"
                autoComplete="off"
                maxLength={DOCUMENT_LIMITS.customTypeLabel + 10}
                className={inputClass}
              />
            )}
          </FormField>
        )}

        <FormField
          id={`${id}-title`}
          label="Document name"
          required
          hint="How it appears in your list and search."
          error={errors.title}
          className="sm:col-span-2"
        >
          {(control) => (
            <Input
              {...control}
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                clearError("title");
              }}
              onBlur={() => checkField("title", title)}
              enterKeyHint="next"
              placeholder={isCustom ? "e.g. Rent agreement" : config.label}
              autoComplete="off"
              maxLength={140}
              className={inputClass}
            />
          )}
        </FormField>

        <FormField
          id={`${id}-number`}
          label={config.numberLabel}
          optional={!config.numberRequired}
          required={config.numberRequired}
          hint={typeId ? rule.hint : undefined}
          error={errors.number}
          className="sm:col-span-2"
        >
          {(control) => (
            <>
              <FormattedInput
                {...control}
                {...rule.input}
                onBlur={() => checkField("number", number)}
                enterKeyHint="next"
                value={number}
                format={rule.format}
                onValueChange={(next) => {
                  setNumber(next);
                  clearError("number");
                }}
                className={numberClass}
              />
              <PersonalSuggestions
                facts={forOwner && !document ? factsFor(details, documentNumberKey(config.id)) : []}
                value={number}
                onPick={(fact) => {
                  setNumber(rule.format(fact.value));
                  clearError("number");
                }}
              />
            </>
          )}
        </FormField>

        {showExpiry && (
          <FormField
            id={`${id}-expires`}
            label="Expires on"
            optional
            error={errors.expiresOn}
            describedBy={status ? `${id}-expiry-status` : undefined}
            className={expiresOn ? undefined : "sm:col-span-2"}
          >
            {(control) => (
              <DatePicker
                {...control}
                value={expiresOn}
                min={issuedOn || undefined}
                onValueChange={(next) => {
                  setExpiresOn(next);
                  setErrors((current) => ({ ...current, expiresOn: validateExpiryDate(next, { issuedOn: issuedOn || undefined }) }));
                }}
              />
            )}
          </FormField>
        )}
        {showExpiry && expiresOn && (
          <FormField
            id={`${id}-reminder`}
            label="Show as due soon"
            hint={notifies ? "With notifications allowed, you're alerted then and on the expiry date" : "Alerts are sent only by the Android app"}
          >
            {(control) => (
              <Select value={reminder} onValueChange={setReminder}>
                <SelectTrigger {...control} className={triggerClass}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={DEFAULT_REMINDER}>{EXPIRY_WINDOW_DAYS} days before (default)</SelectItem>
                  {REMINDER_OPTIONS.filter((days) => days !== EXPIRY_WINDOW_DAYS).map((days) => (
                    <SelectItem key={days} value={String(days)}>
                      {plural(days, "day")} before
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FormField>
        )}
        {showExpiry && status && (
          <p
            id={`${id}-expiry-status`}
            aria-live="polite"
            className={cn(
              "flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium sm:col-span-2 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200",
              expiryToneClass[status.tone]
            )}
          >
            <CalendarClock className="size-4 shrink-0" aria-hidden />
            {status.label}
          </p>
        )}
      </div>

      <Accordion type="multiple" value={sections} onValueChange={setSections} className="rounded-xl border bg-card px-4">
        <DetailAccordionSection value="more" title="More details" icon={SlidersHorizontal}>
          <div className="grid gap-4 pt-1 sm:grid-cols-2">
            <FormField id={`${id}-holder`} label="Name on document" optional error={errors.holder} className="sm:col-span-2">
              {(control) => (
                <>
                  <Input
                    {...control}
                    value={holderName}
                    onChange={(event) => changeHolder(event.target.value)}
                    onBlur={() => checkField("holder", holderName)}
                    autoComplete="name"
                    maxLength={DOCUMENT_LIMITS.holder + 10}
                    className={inputClass}
                  />
                  <PersonalSuggestions facts={factsFor(details, "fullName")} value={holderName} onPick={(fact) => changeHolder(fact.value)} />
                </>
              )}
            </FormField>

            {config.fields.map(renderField)}
            <FormField id={`${id}-issuer`} label={config.issuerLabel} optional error={errors.issuer} className="sm:col-span-2">
              {(control) => (
                <Input
                  {...control}
                  value={issuer}
                  onBlur={() => checkField("issuer", issuer)}
                  onChange={(event) => {
                    setIssuer(event.target.value);
                    clearError("issuer");
                  }}
                  placeholder={isCustom ? undefined : config.issuerPlaceholder}
                  autoComplete="off"
                  maxLength={DOCUMENT_LIMITS.issuer + 10}
                  className={inputClass}
                />
              )}
            </FormField>
            <FormField id={`${id}-issued`} label="Issued on" optional error={errors.issuedOn} className="sm:col-span-2">
              {(control) => (
                <DatePicker
                  {...control}
                  value={issuedOn}
                  max={todayIso()}
                  onValueChange={(next) => {
                    setIssuedOn(next);
                    setErrors((current) => ({ ...current, issuedOn: validateIssueDate(next), expiresOn: expiresOn ? validateExpiryDate(expiresOn, { issuedOn: next || undefined }) : null }));
                  }}
                />
              )}
            </FormField>
            <FormField
              id={`${id}-set`}
              label="Set"
              optional
              hint="Keeps documents together, like all marksheets of one course."
              error={errors.set}
              className="sm:col-span-2"
            >
              {(control) => (
                <>
                  <Input
                    {...control}
                    value={set}
                    list={`${id}-sets`}
                    placeholder="e.g. B.Tech marksheets"
                    autoComplete="off"
                    maxLength={DOCUMENT_LIMITS.set + 10}
                    onBlur={() => checkField("set", set)}
                    onChange={(event) => {
                      setSet(event.target.value);
                      clearError("set");
                    }}
                    className={inputClass}
                  />
                  <datalist id={`${id}-sets`}>
                    {allDocumentSets(documents).map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </>
              )}
            </FormField>
            {documents.some((item) => item.id !== document?.id) && (
              <div className="sm:col-span-2">
                <DocumentLinksField documents={documents.filter((item) => item.id !== document?.id)} linkedIds={linkedIds} onChange={setLinkedIds} />
              </div>
            )}
            <div className="sm:col-span-2">
              <DocumentTagsInput
                id={`${id}-tags`}
                tags={tags}
                suggestions={tagSuggestions}
                error={errors.tags}
                onChange={(next) => {
                  setTags(next);
                  clearError("tags");
                }}
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <CustomFieldsEditor
                fields={customFields}
                onChange={(next) => {
                  setCustomFields(next);
                  setErrors((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !key.startsWith("custom:"))));
                }}
                personal={forOwner}
                invalid={customErrors.length > 0}
                errorId="custom-fields-error"
              />
              {customErrors.map(({ key, label, index, message }, position) => (
                <p
                  key={key}
                  id={position === 0 ? "custom-fields-error" : undefined}
                  data-invalid-anchor
                  data-focus-label={label}
                  role="alert"
                  className="text-xs text-destructive"
                >
                  Field {index + 1}: {message}
                </p>
              ))}
            </div>
          </div>
        </DetailAccordionSection>
      </Accordion>

      {!document && (
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full md:h-9"
          onClick={() => {
            addAnotherRef.current = true;
            formRef.current?.requestSubmit();
          }}
        >
          <CopyPlus aria-hidden />
          Save and add another
        </Button>
      )}
    </form>
  );
}
