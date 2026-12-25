"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Cake, CalendarDays, ChevronDown, ReceiptText, SlidersHorizontal, Smartphone } from "lucide-react";
import { toast } from "sonner";
import type { Reminder, ReminderRepeat } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useIsDesktop } from "@/lib/use-media-query";
import { localDateIso, newId, nowIso, plural, todayIso } from "@/lib/format";
import { alertSummary, ALERT_OPTIONS, applyReminderDraft, MAX_REMINDER_LINKS, missesNotification, reminderDraft, validateReminder, type ReminderDraft, type ReminderErrors } from "@/lib/important-dates";
import { isYearlessDate } from "@/lib/validation/date";
import { TEXT_LIMITS } from "@/lib/validation/text";
import { useReminderPermission } from "@/lib/reminders/use-reminder-permission";
import { normalizeUrl, validateUrl } from "@/lib/validation/url";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DatePicker } from "@/components/common/date-picker";
import { FormField, inputClass } from "@/components/common/form-field";
import { DISCARD_DESCRIPTION, useUnsavedChanges } from "@/components/common/form-overlay";
import { MoneyInput } from "@/components/common/money-input";
import { TimePicker } from "@/components/common/time-picker";
import { useAttachmentActions } from "@/components/files/use-attachment-actions";
import { useNow } from "@/components/important-dates/use-now";
import { ReminderAttachmentsField } from "@/components/important-dates/reminder-attachments-field";

export const REMINDER_FORM_ID = "reminder-form";

const quickDates = [
  { label: "Today", days: 0 },
  { label: "Tomorrow", days: 1 },
  { label: "Next week", days: 7 },
];

const repeats: { value: ReminderRepeat | "none"; label: string }[] = [
  { value: "none", label: "Once" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
];

const alertLabels: Record<(typeof ALERT_OPTIONS)[number], string> = { 7: "1 week before", 3: "3 days before", 1: "1 day before", 0: "On the day" };

const kindClass = "h-11 w-full data-[state=on]:bg-primary data-[state=on]:text-primary-foreground md:h-9";

function endOfMonth() {
  const now = new Date();
  return localDateIso(new Date(now.getFullYear(), now.getMonth() + 1, 0));
}

function dateIn(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return localDateIso(date);
}

type ReminderFormProps = { reminder?: Reminder; startAsBill?: boolean; onSubmit: (reminder: Reminder) => void };

export function ReminderForm({ reminder, startAsBill = false, onSubmit }: ReminderFormProps) {
  const isDesktop = useIsDesktop();
  const { supported } = useReminderPermission();
  const [draft, setDraft] = useState<ReminderDraft>(() => reminderDraft(reminder, startAsBill));
  const [more, setMore] = useState(() => Boolean(reminder?.note || reminder?.time || reminder?.files.length || reminder?.urls.length));
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [errors, setErrors] = useState<ReminderErrors>({});
  const formRef = useRef<HTMLFormElement>(null);
  const submitted = useRef(false);
  const [originalIds] = useState(() => new Set((reminder?.files ?? []).map((file) => file.id)));
  const { remove } = useAttachmentActions();
  const removeRef = useRef(remove);
  const filesRef = useRef(draft.files);
  const now = useNow();
  const missed = draft.notify && missesNotification({ ...draft, date: draft.isRecharge ? draft.remindOn || draft.validUntil || "" : draft.date }, now) && Boolean(draft.isRecharge ? draft.remindOn || draft.validUntil : draft.date);
  const unsaved = draft.files.some((file) => !originalIds.has(file.id));

  useUnsavedChanges(
    { draft, link, uploading },
    unsaved || uploading ? `${DISCARD_DESCRIPTION} Files you uploaded here will be deleted from your vault.` : DISCARD_DESCRIPTION
  );

  useEffect(() => {
    removeRef.current = remove;
    filesRef.current = draft.files;
  });

  useEffect(
    () => () => {
      if (submitted.current) return;
      const orphans = filesRef.current.filter((file) => !originalIds.has(file.id));
      for (const file of orphans) void removeRef.current(file).catch(() => undefined);
      if (orphans.length) toast(`Discarded ${plural(orphans.length, "unsaved file")}`);
    },
    [originalIds]
  );

  function update(patch: Partial<ReminderDraft>) {
    setDraft((current) => ({ ...current, ...patch }));
    setErrors((current) => ({ ...current, ...Object.fromEntries(Object.keys(patch).map((key) => [key, null])) }));
  }

  function changeKind(kind: string) {
    if (!kind) return;
    const isBirthday = kind === "birthday";
    const switched = isBirthday !== Boolean(draft.isBirthday);
    const isBill = kind === "bill";
    update({
      isBirthday,
      isBill,
      ...(!isBill ? { isRecharge: false } : {}),
      ...(switched && (!isBirthday || isYearlessDate(draft.date)) ? { date: "" } : {}),
      ...(isBirthday ? { repeat: "none" } : {}),
      ...(!reminder && isBill ? { alertDays: [3, 1, 0], repeat: "monthly" } : {}),
    });
    setErrors((current) => ({ ...current, date: null }));
  }

  const onBusyChange = useCallback((busy: boolean) => {
    setUploading(busy);
    if (!busy) setFileError(null);
  }, []);

  function checkField(key: "title" | "amount") {
    if (!(key === "title" ? draft.title : draft.amount)?.trim()) return;
    const error = validateReminder(draft)[key];
    if (error) setErrors((current) => ({ ...current, [key]: error }));
  }

  function toggleAlert(days: number, on: boolean) {
    const current = draft.alertDays ?? [0];
    const next = on ? [...current, days] : current.filter((value) => value !== days);
    if (next.length === 0) update({ notify: false, alertDays: [0] });
    else update({ alertDays: next.sort((a, b) => b - a) });
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = validateReminder(draft);
    const pendingUrl = link.trim() ? normalizeUrl(link) : null;
    const nextLinkError = link.trim() ? validateUrl(link) : null;
    setErrors(next);
    setLinkError(nextLinkError);
    setFileError(uploading ? "Wait for uploads to finish, or cancel them" : null);
    if (Object.values(next).some(Boolean) || nextLinkError || uploading) {
      if (next.time || next.note || nextLinkError || uploading) setMore(true);
      window.setTimeout(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 0);
      return;
    }
    submitted.current = true;
    const urls = pendingUrl && !draft.urls.includes(pendingUrl) ? [...draft.urls, pendingUrl].slice(0, MAX_REMINDER_LINKS) : draft.urls;
    onSubmit(applyReminderDraft(reminder, { ...draft, urls }, { id: newId("rem"), now: nowIso() }));
  }

  const notifyBlock = (
    <div className="space-y-2">
          <div className="flex min-h-11 items-center justify-between gap-4 rounded-lg border px-3 py-2.5">
            <div>
              <Label htmlFor="reminder-notify" className="text-sm font-medium">
                Notify me
              </Label>
              <p id="reminder-notify-hint" aria-live="polite" className={cn("text-xs", draft.notify && missed ? "text-warning" : "text-muted-foreground")}>
                {!draft.notify
                  ? "No notifications for this item"
                  : missed
                    ? "That time has passed, so you won't get an alert. Choose a later time."
                    : `${alertSummary(draft.alertDays, draft.time)}${supported ? "" : " Alerts arrive on the Vault Android app."}`}
              </p>
              {!draft.notify && (
                <button
                  type="button"
                  onClick={() => update({ notify: true })}
                  className="relative rounded-sm text-xs font-medium text-primary underline-offset-4 outline-none after:absolute after:-inset-x-2 after:-inset-y-3.5 hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Turn back on
                </button>
              )}
            </div>
            <Switch
              id="reminder-notify"
              aria-describedby="reminder-notify-hint"
              checked={draft.notify}
              onCheckedChange={(notify) => update({ notify })}
            />
          </div>
      {draft.notify && (
        <div role="group" aria-label="When to alert you" className="flex flex-wrap gap-2">
          {ALERT_OPTIONS.map((days) => {
            const active = (draft.alertDays ?? [0]).includes(days);
            return (
              <Button
                key={days}
                type="button"
                variant={active ? "secondary" : "outline"}
                aria-pressed={active}
                className={cn("h-11 rounded-full px-3 md:h-8", active && "border-primary/40 bg-primary/10 text-primary")}
                onClick={() => toggleAlert(days, !active)}
              >
                {alertLabels[days]}
              </Button>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <form ref={formRef} id={REMINDER_FORM_ID} onSubmit={submit} noValidate className="space-y-4">
      <ToggleGroup
        type="single"
        variant="outline"
        spacing={0}
        aria-label="Type"
        value={draft.isBirthday ? "birthday" : draft.isBill ? "bill" : "date"}
        onValueChange={changeKind}
        className="grid w-full grid-cols-3"
      >
        <ToggleGroupItem value="date" className={kindClass}>
          <CalendarDays aria-hidden />
          Date
        </ToggleGroupItem>
        <ToggleGroupItem value="bill" className={kindClass}>
          <ReceiptText aria-hidden />
          Bill
        </ToggleGroupItem>
        <ToggleGroupItem value="birthday" className={kindClass}>
          <Cake aria-hidden />
          Birthday
        </ToggleGroupItem>
      </ToggleGroup>

      <FormField id="reminder-title" label="Name" required error={errors.title}>
        {(control) => (
          <Input
            {...control}
            autoFocus={!reminder && isDesktop}
            value={draft.title}
            onChange={(event) => update({ title: event.target.value })}
            onBlur={() => checkField("title")}
            placeholder={draft.isBirthday ? "e.g. Asha's birthday" : draft.isBill ? "e.g. Electricity bill" : "e.g. Renew car insurance"}
            autoComplete="off"
            maxLength={TEXT_LIMITS.title + 10}
            className={inputClass}
          />
        )}
      </FormField>

      {draft.isBill && (
        <FormField id="reminder-amount" label="Amount" optional hint="Leave empty if it changes each time" error={errors.amount}>
          {(control) => <MoneyInput {...control} value={draft.amount ?? ""} onValueChange={(amount) => update({ amount })} onBlur={() => checkField("amount")} placeholder="e.g. 1,200" />}
        </FormField>
      )}

      {draft.isBill && (
        <div className="space-y-3">
          <div className="flex min-h-11 items-center justify-between gap-4 rounded-lg border px-3 py-2.5">
            <div>
              <Label htmlFor="reminder-recharge" className="flex items-center gap-2 text-sm font-medium">
                <Smartphone className="size-4 text-muted-foreground" aria-hidden />
                Recharge
              </Label>
              <p className="text-xs text-muted-foreground">Track when a plan expires</p>
            </div>
            <Switch id="reminder-recharge" checked={Boolean(draft.isRecharge)} onCheckedChange={(isRecharge) => update({ isRecharge, ...(isRecharge && !reminder ? { repeat: "none", alertDays: [1, 0] } : {}) })} />
          </div>
          {draft.isRecharge && (
            <div className="space-y-4 rounded-lg border p-3">
              <FormField id="reminder-provider" label="Provider" optional>
                {(control) => <Input {...control} value={draft.provider ?? ""} onChange={(event) => update({ provider: event.target.value })} placeholder="e.g. Jio, Airtel" maxLength={40} autoComplete="off" className={inputClass} />}
              </FormField>
              <FormField id="reminder-number" label="Number" optional>
                {(control) => <Input {...control} value={draft.number ?? ""} onChange={(event) => update({ number: event.target.value })} inputMode="tel" placeholder="Mobile, DTH or account number" maxLength={24} autoComplete="off" className={inputClass} />}
              </FormField>
              <FormField id="reminder-valid-until" label="Valid until" required error={errors.validUntil}>
                {(control) => <DatePicker {...control} value={draft.validUntil ?? ""} onValueChange={(validUntil) => update({ validUntil })} />}
              </FormField>
              <FormField id="reminder-remind-on" label="Remind me on" optional hint="Leave empty to remind on the valid until date" error={errors.remindOn}>
                {(control) => <DatePicker {...control} value={draft.remindOn ?? ""} onValueChange={(remindOn) => update({ remindOn })} />}
              </FormField>
            </div>
          )}
        </div>
      )}

      {!draft.isRecharge && <div className="space-y-2">
        <div className="grid gap-3">
          <FormField
            id="reminder-date"
            label={draft.isBirthday ? "Birthday" : draft.isBill ? "Due date" : "Date"}
            required
            error={errors.date}
            hint={draft.isBirthday ? "Repeats every year. The year is optional" : undefined}
          >
            {(control) => (
              <DatePicker
                {...control}
                key={String(draft.isBirthday)}
                max={draft.isBirthday ? todayIso() : undefined}
                optionalYear={draft.isBirthday}
                value={draft.date}
                onValueChange={(date) => update({ date })}
              />
            )}
          </FormField>
        </div>
        {!draft.isBirthday && (
          <div className="flex flex-wrap gap-2">
            {[...quickDates.map(({ label, days }) => ({ label, date: dateIn(days) })), { label: "End of month", date: endOfMonth() }].map(({ label, date }) => {
              const active = draft.date === date;
              return (
                <Button
                  key={label}
                  type="button"
                  variant={active ? "secondary" : "outline"}
                  aria-pressed={active}
                  className="h-11 rounded-full px-3 md:h-8"
                  onClick={() => update({ date })}
                >
                  {label}
                </Button>
              );
            })}
          </div>
        )}
      </div>}

      {!draft.isBirthday && !draft.isRecharge && (
        <fieldset className="space-y-1.5">
          <legend className="text-xs font-medium text-muted-foreground">Repeats</legend>
          <ToggleGroup
            type="single"
            variant="outline"
            spacing={0}
            aria-label="Repeats"
            value={draft.repeat ?? "none"}
            onValueChange={(value) => value && update({ repeat: value as ReminderRepeat | "none" })}
            className="grid w-full grid-cols-3"
          >
            {repeats.map(({ value, label }) => (
              <ToggleGroupItem key={value} value={value} className={kindClass}>
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </fieldset>
      )}

      {notifyBlock}

      <div className="rounded-xl border">
      <button
        type="button"
        aria-expanded={more}
        aria-controls="reminder-more"
        onClick={() => setMore((value) => !value)}
        className="flex min-h-12 w-full items-center justify-between rounded-xl px-4 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex items-center gap-2.5">
          <SlidersHorizontal className="size-4 text-muted-foreground" aria-hidden />
          More details
        </span>
        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none", more && "rotate-180")} aria-hidden />
      </button>
      <div id="reminder-more" hidden={!more} className="space-y-4 px-4 pb-4">
      <FormField id="reminder-time" label="Time" optional hint="Alerts come at 9:00 am if you leave this empty" error={errors.time}>
        {(control) => <TimePicker {...control} value={draft.time} onValueChange={(time) => update({ time })} />}
      </FormField>
      <FormField id="reminder-note" label="Note" optional error={errors.note}>
        {(control) => <Textarea {...control} value={draft.note} onChange={(event) => update({ note: event.target.value })} placeholder="e.g. Policy number, where to pay" className="max-h-48" />}
      </FormField>

      <ReminderAttachmentsField
        files={draft.files}
        urls={draft.urls}
        link={link}
        linkError={linkError}
        onFilesChange={(files) => update({ files })}
        onUrlsChange={(urls) => update({ urls })}
        onLinkChange={setLink}
        onLinkError={setLinkError}
        onBusyChange={onBusyChange}
      />
      {fileError && (
        <p role="alert" className="text-xs text-destructive">
          {fileError}
        </p>
      )}
      </div>
      </div>
    </form>
  );
}
