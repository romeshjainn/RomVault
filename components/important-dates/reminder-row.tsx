import { BellOff, Check, MoreHorizontal, Paperclip, Pencil, Repeat, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Reminder } from "@/lib/types";
import { attachmentCount, birthdayAge, reminderDate, reminderDistance, reminderTone, reminderWhen, type ReminderStatus } from "@/lib/important-dates";
import { formatShortDate, plural } from "@/lib/format";
import { useReminderPermission } from "@/lib/reminders/use-reminder-permission";
import { Amount } from "@/components/money/amount";
import { useShowAmounts } from "@/components/money/use-show-amounts";
import { KindIcon, reminderKind } from "@/components/important-dates/kind-icon";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

type ReminderRowProps = {
  reminder: Reminder;
  status: ReminderStatus;
  now: Date;
  onOpen: () => void;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
};

export function ReminderRow({ reminder, status, now, onOpen, onToggle, onEdit, onDelete }: ReminderRowProps) {
  const [showAmounts] = useShowAmounts();
  const { supported } = useReminderPermission();
  const done = status === "completed";
  const date = reminderDate(reminder, now);
  const age = reminder.birthday && birthdayAge(reminder.birthday, date);
  const attachments = attachmentCount(reminder);

  return (
    <li className="flex items-center pr-1">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-15 min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <KindIcon {...reminderKind(reminder)} />
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate text-sm font-medium", done && "text-muted-foreground line-through")}>{reminder.title}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
            {!done && <span className={cn("shrink-0 font-medium md:hidden", reminderTone(reminder, now))}>{reminderDistance(reminder, now)}</span>}
            <time dateTime={reminder.time ? `${date}T${reminder.time}` : date} className="font-mono tabular-nums">
              {reminderWhen(reminder)}
            </time>
            {reminder.bill && (
              <span className="shrink-0">
                {reminder.bill.amount === undefined ? "Bill" : <Amount value={reminder.bill.amount} show={showAmounts} />}
              </span>
            )}
            {reminder.salary && (
              <span className="shrink-0">
                <Amount value={reminder.salary.amount} show={showAmounts} />
              </span>
            )}
            {reminder.recharge && (
              <span>
                {reminder.recharge.provider ?? "Recharge"} · valid until {formatShortDate(reminder.recharge.validUntil)}
              </span>
            )}
            {reminder.repeat && (
              <span className="flex shrink-0 items-center gap-1">
                <Repeat className="size-3" aria-hidden />
                <span className="sr-only">Repeats </span>
                {reminder.repeat.every === "monthly" ? "Monthly" : "Yearly"}
              </span>
            )}
            {reminder.birthday && <span className="shrink-0">{age ? `Turns ${age}` : "Birthday"}</span>}
            {attachments > 0 && (
              <span className="flex shrink-0 items-center gap-1">
                <Paperclip className="size-3" aria-hidden />
                <span className="font-mono tabular-nums" aria-hidden>
                  {attachments}
                </span>
                <span className="sr-only">{plural(attachments, "attachment")}</span>
              </span>
            )}
            {supported && !reminder.notify && !done && (
              <span className="flex shrink-0 items-center">
                <BellOff className="size-3" aria-hidden />
                <span className="sr-only">Notification off</span>
              </span>
            )}
          </span>
        </span>
        {!done && <span className={cn("shrink-0 text-xs font-medium max-md:hidden", reminderTone(reminder, now))}>{reminderDistance(reminder, now)}</span>}
      </button>
      {(!reminder.birthday || status === "today") && (
        <button
          type="button"
          role="checkbox"
          aria-checked={done}
          aria-label={reminder.salary ? `Mark ${reminder.title} as received` : reminder.bill ? `${reminder.title} paid` : `${reminder.title} done`}
          onClick={onToggle}
          className="group/check flex size-11 shrink-0 items-center justify-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span
            className={cn(
              "flex size-5 items-center justify-center rounded-full border transition-colors duration-150",
              done
                ? "border-success bg-success text-background"
                : "border-muted-foreground/50 text-transparent group-hover/check:border-success group-hover/check:text-success"
            )}
          >
            <Check className="size-3" strokeWidth={3} aria-hidden />
          </span>
        </button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-11 shrink-0 text-muted-foreground md:size-9" aria-label={`More actions for ${reminder.title}`}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil aria-hidden />
            Edit
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={onDelete}>
            <Trash2 aria-hidden />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
