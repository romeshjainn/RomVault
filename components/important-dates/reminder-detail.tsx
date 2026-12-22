"use client";

import { useState } from "react";
import { Bell, BellOff, Cake, Check, ExternalLink, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Reminder } from "@/lib/types";
import { attachmentCount, birthdayAge, recentPayments, reminderDate, reminderDistance, reminderStatus, reminderStatuses, reminderToneClass, reminderWhen } from "@/lib/important-dates";
import { formatDate, formatDateTime } from "@/lib/format";
import { useReminderPermission } from "@/lib/reminders/use-reminder-permission";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { DetailOverlay } from "@/components/common/detail-overlay";
import { Amount } from "@/components/money/amount";
import { useShowAmounts } from "@/components/money/use-show-amounts";
import { LinkPreview } from "@/components/notes/link-preview";
import { LinkedText } from "@/components/notes/linked-text";
import { RelatedItemsSection } from "@/components/relations/related-items-section";
import { ReminderFile } from "@/components/important-dates/reminder-file";
import { normalizeUrl } from "@/lib/validation/url";

type ReminderDetailProps = {
  reminder: Reminder | null;
  now: Date;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onToggle: (reminder: Reminder) => void;
  onNotifyChange: (reminder: Reminder, notify: boolean) => void;
  onEdit: (reminder: Reminder) => void;
  onDelete: (reminder: Reminder) => void;
  onNavigate: () => void;
};

export function ReminderDetail({ reminder: current, now, open, onOpenChange, onToggle, onNotifyChange, onEdit, onDelete, onNavigate }: ReminderDetailProps) {
  const [shown, setShown] = useState(current);
  const [showAmounts] = useShowAmounts();
  const { supported } = useReminderPermission();
  if (current && current !== shown) setShown(current);

  const reminder = current ?? shown;
  if (!reminder) return null;

  const status = reminderStatus(reminder, now);
  const done = status === "completed";
  const date = reminderDate(reminder, now);
  const age = reminder.birthday && birthdayAge(reminder.birthday, date);
  const payments = recentPayments(reminder);
  const NotifyIcon = reminder.notify ? Bell : BellOff;

  return (
    <DetailOverlay
      open={open}
      onOpenChange={onOpenChange}
      title={reminder.title}
      description={reminderWhen(reminder)}
      footer={
        <>
          {reminder.birthday && status !== "today" ? (
            <Button variant="outline" className="h-11 flex-1 md:h-9" aria-label={`Edit ${reminder.title}`} onClick={() => onEdit(reminder)}>
              <Pencil aria-hidden />
              Edit
            </Button>
          ) : (
            <>
              <Button variant={done ? "outline" : "default"} className="h-11 flex-1 md:h-9" onClick={() => onToggle(reminder)}>
                {done ? <RotateCcw aria-hidden /> : <Check aria-hidden />}
                {done ? "Mark not done" : reminder.salary ? "Mark as received" : reminder.bill ? "Mark paid" : "Mark done"}
              </Button>
              <Button variant="outline" size="icon" className="size-11 md:size-9" aria-label={`Edit ${reminder.title}`} onClick={() => onEdit(reminder)}>
                <Pencil aria-hidden />
              </Button>
            </>
          )}
          <Button
            variant="outline"
            size="icon"
            className="size-11 text-destructive hover:bg-destructive/10 hover:text-destructive md:size-9"
            aria-label={`Delete ${reminder.title}`}
            onClick={() => onDelete(reminder)}
          >
            <Trash2 aria-hidden />
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <p className="flex items-baseline justify-between gap-4 text-sm">
          <span className={cn("font-medium", reminderToneClass[status])}>{reminderStatuses[status]}</span>
          <span className="text-muted-foreground">
            {reminder.completedAt ? formatDateTime(reminder.completedAt) : reminderDistance(reminder, now)}
          </span>
        </p>

        {reminder.birthday && (
          <p className="flex items-center gap-2 text-sm">
            <Cake className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span>
              {age ? `Turns ${age} on ` : "Next birthday "}
              <time dateTime={date} className="font-mono tabular-nums">
                {formatDate(date)}
              </time>
            </span>
          </p>
        )}

        {(reminder.salary || reminder.recharge) && (
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {reminder.salary && (
              <div>
                <dt className="text-xs text-muted-foreground">Salary</dt>
                <dd className="mt-0.5 font-medium">
                  <Amount value={reminder.salary.amount} show={showAmounts} />
                </dd>
              </div>
            )}
            {reminder.salary?.pf && (
              <div>
                <dt className="text-xs text-muted-foreground">PF contribution</dt>
                <dd className="mt-0.5 font-medium">
                  <Amount value={reminder.salary.pf.employee} show={showAmounts} />
                </dd>
              </div>
            )}
            {reminder.recharge && (
              <>
                {(reminder.recharge.provider || reminder.recharge.number) && (
                  <div>
                    <dt className="text-xs text-muted-foreground">Recharge</dt>
                    <dd className="mt-0.5 font-medium">{[reminder.recharge.provider, reminder.recharge.number].filter(Boolean).join(" · ")}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-xs text-muted-foreground">Valid until</dt>
                  <dd className="mt-0.5 font-medium">{formatDate(reminder.recharge.validUntil)}</dd>
                </div>
                {reminder.recharge.remindOn && (
                  <div>
                    <dt className="text-xs text-muted-foreground">Remind me on</dt>
                    <dd className="mt-0.5 font-medium">{formatDate(reminder.recharge.remindOn)}</dd>
                  </div>
                )}
              </>
            )}
          </dl>
        )}

        {(reminder.bill?.amount !== undefined || reminder.repeat) && (
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {reminder.bill?.amount !== undefined && (
              <div>
                <dt className="text-xs text-muted-foreground">Amount</dt>
                <dd className="mt-0.5 font-medium">
                  <Amount value={reminder.bill.amount} show={showAmounts} />
                </dd>
              </div>
            )}
            {reminder.repeat && (
              <div>
                <dt className="text-xs text-muted-foreground">Repeats</dt>
                <dd className="mt-0.5 font-medium">{reminder.repeat.every === "monthly" ? "Every month" : "Every year"}</dd>
              </div>
            )}
          </dl>
        )}

        {payments.length > 0 && (
          <section className="space-y-2" aria-label="Recent payments">
            <h3 className="text-xs font-medium text-muted-foreground">Recent payments</h3>
            <ul className="divide-y rounded-lg border">
              {payments.map((payment, index) => (
                <li key={`${payment.dueOn}:${payment.paidOn}:${index}`} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                  <span className="min-w-0">
                    <span className="block font-medium">Paid {formatDate(payment.paidOn)}</span>
                    <span className="block text-xs text-muted-foreground">Due {formatDate(payment.dueOn)}</span>
                  </span>
                  {payment.amount !== undefined && <Amount value={payment.amount} show={showAmounts} />}
                </li>
              ))}
            </ul>
          </section>
        )}

        {reminder.note && <LinkedText text={reminder.note} className="text-sm" />}

        {attachmentCount(reminder) > 0 && (
          <section className="space-y-2" aria-label="Attachments">
            <h3 className="text-xs font-medium text-muted-foreground">Attachments</h3>
            <ul className="space-y-2">
              {reminder.files.map((file) => (
                <ReminderFile key={file.id} file={file} />
              ))}
              {reminder.urls.map((url) => (
                <li key={url}>
                  <a
                    href={normalizeUrl(url) ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group relative block rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <LinkPreview note={{ url }} size="lg" className="pr-10 transition-colors duration-150 group-hover:bg-muted/50" />
                    <ExternalLink className="absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        <RelatedItemsSection item={{ collection: "reminders", id: reminder.id }} onNavigate={onNavigate} />

        {!done && (
          <div className="flex min-h-12 items-center justify-between gap-4 rounded-lg border px-3 py-2.5">
            <div>
              <Label htmlFor="reminder-detail-notify" className="flex items-center gap-2 text-sm font-medium">
                <NotifyIcon className="size-4 text-muted-foreground" aria-hidden />
                Notify me
              </Label>
              {!supported && (
                <p id="reminder-detail-notify-hint" className="mt-0.5 text-xs text-muted-foreground">
                  Alerts arrive on the Vault Android app
                </p>
              )}
            </div>
            <Switch id="reminder-detail-notify" aria-describedby={supported ? undefined : "reminder-detail-notify-hint"} checked={reminder.notify} onCheckedChange={(notify) => onNotifyChange(reminder, notify)} />
          </div>
        )}
      </div>
    </DetailOverlay>
  );
}
