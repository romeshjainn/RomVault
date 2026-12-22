import { CreditCard } from "lucide-react";
import type { BankAccount } from "@/lib/types";
import { MASKED_AMOUNT, formatInr, lastFour, plural } from "@/lib/format";
import { FaceHeader, FaceShell } from "@/components/finance/face-shell";

type BankAccountCardProps = {
  account: BankAccount;
  showBalance: boolean;
  cardCount: number;
};

export function BankAccountCard({ account, showBalance, cardCount }: BankAccountCardProps) {
  return (
    <FaceShell as="span" bank={account.bank} bankName={account.bankName}>
      <FaceHeader
        as="span"
        bank={account.bank}
        bankName={account.bankName}
        subtitle={[account.nickname, account.type].filter(Boolean).join(" · ")}
        trailing={
          account.primary && <span className="shrink-0 rounded-md bg-face-foreground/15 px-2 py-0.5 text-xs font-medium">Primary</span>
        }
      />

      <span className="block font-mono text-sm tracking-wider text-face-foreground/85 tabular-nums">
        {account.accountNumber ? `•••• •••• ${lastFour(account.accountNumber)}` : "Number not added"}
      </span>

      <span className="flex items-end justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-xs text-face-foreground/80">Current balance</span>
          <span
            key={String(showBalance)}
            className="block truncate font-mono text-xl font-semibold tracking-tight tabular-nums motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
          >
            {account.balance === undefined ? "Not added" : showBalance ? formatInr(account.balance) : MASKED_AMOUNT}
          </span>
        </span>
        {cardCount > 0 && (
          <span className="flex shrink-0 items-center gap-1 pb-1 text-xs text-face-foreground/80">
            <CreditCard className="size-3.5" aria-hidden />
            {plural(cardCount, "card")}
          </span>
        )}
      </span>
    </FaceShell>
  );
}
