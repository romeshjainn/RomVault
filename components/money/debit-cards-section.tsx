import Link from "next/link";
import { CreditCard as CardIcon, ExternalLink, Plus } from "lucide-react";
import type { BankAccount, DebitCard } from "@/lib/types";
import { plural } from "@/lib/format";
import { byId, accountLabel } from "@/lib/selectors";
import { Button } from "@/components/ui/button";
import { MoneyPanel, type MoneyPanelToggle } from "@/components/money/money-panel";

type DebitCardsSectionProps = MoneyPanelToggle & { cards: DebitCard[]; accounts: BankAccount[] };

export function DebitCardsSection({ cards, accounts, open, onOpenChange }: DebitCardsSectionProps) {
  return (
    <MoneyPanel
      id="debit-cards"
      label="Debit cards"
      icon={CardIcon}
      tint="text-cat-debit"
      summary={cards.length > 0 ? plural(cards.length, "card") : "None yet"}
      show={false}
      tag="info"
      open={open}
      onOpenChange={onOpenChange}
      action={
        <Button variant="ghost" className="h-11 px-3 md:h-9" aria-label="Add to debit cards" asChild>
          <Link href="/debit-cards?new=1">
            <Plus aria-hidden />
            Add
          </Link>
        </Button>
      }
    >
      {cards.length > 0 ? (
        <ul className="divide-y border-t">
          {cards.map((card) => {
            const account = byId(accounts, card.accountId);
            return (
              <li key={card.id}>
                <Link
                  href={`/debit-cards?id=${card.id}`}
                  className="flex min-h-14 items-center gap-3 py-2.5 pr-4 pl-4 outline-none transition-colors duration-150 hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset md:pl-5"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{card.nickname}</span>
                    <span className="block truncate text-xs text-muted-foreground">{account ? `Linked to ${accountLabel(account)}` : "Not linked to an account"}</span>
                  </span>
                  <ExternalLink className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="border-t px-4 py-4 text-sm text-muted-foreground md:px-5">No debit cards yet.</p>
      )}
      <p className="border-t px-4 py-2 text-xs text-muted-foreground md:px-5">Spends from the linked bank account, so it isn&apos;t counted again in your total.</p>
    </MoneyPanel>
  );
}
