import { Banknote, Cake, CalendarDays, ReceiptText, Smartphone, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Reminder } from "@/lib/types";

type KindIconProps = { icon: LucideIcon; tint: string };

export function reminderKind(reminder: Reminder): KindIconProps {
  if (reminder.salary) return { icon: Banknote, tint: "text-cat-bank" };
  if (reminder.recharge) return { icon: Smartphone, tint: "text-cat-contact" };
  if (reminder.birthday) return { icon: Cake, tint: "text-cat-note" };
  if (reminder.bill) return { icon: ReceiptText, tint: "text-cat-bill" };
  return { icon: CalendarDays, tint: "text-cat-identity" };
}

export function KindIcon({ icon: Icon, tint }: KindIconProps) {
  return (
    <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg bg-current/10", tint)}>
      <Icon className="size-4" aria-hidden />
    </span>
  );
}
