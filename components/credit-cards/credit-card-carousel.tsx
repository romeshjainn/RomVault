"use client";

import { Repeat } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CreditCard } from "@/lib/types";
import { endingOf } from "@/lib/format";
import { creditCardFace } from "@/lib/cards";
import { billToneClass } from "@/lib/card-bills";
import { amount } from "@/lib/credit-cards";
import { useToday } from "@/lib/use-today";
import { PaymentCard } from "@/components/cards/payment-card";
import { CardBack, type CardSecrets } from "@/components/cards/card-back";
import { FlipCard, type FlipReveal } from "@/components/finance/flip-card";
import { cardDues, duesWord } from "@/components/credit-cards/card-dues";

type CreditCardCarouselProps = {
  cards: CreditCard[];
  selectedId: string;
  reveal: FlipReveal<CardSecrets>;
  showAmounts: boolean;
  onSelect: (id: string) => void;
};

function duesClass(tone: keyof typeof billToneClass, clear: boolean) {
  if (clear) return "text-muted-foreground";
  return tone === "idle" || tone === "paid" ? "text-foreground" : billToneClass[tone];
}

export function CreditCardCarousel({ cards, selectedId, reveal, showAmounts, onSelect }: CreditCardCarouselProps) {
  const today = useToday();
  return (
    <FlipCard
      items={cards}
      selectedId={selectedId}
      onSelect={onSelect}
      reveal={reveal}
      getId={(card) => card.id}
      getLabel={(card) => {
        const dues = cardDues(card, today);
        const status = dues.kind === "clear" ? "no dues" : showAmounts ? `${amount(dues.amount, true)} ${duesWord(dues, dues.tone === "overdue")}` : duesWord(dues, dues.tone === "overdue");
        const note = dues.note ? `, ${dues.note}` : "";
        return `${card.nickname}, ${creditCardFace(card).bankName} card${endingOf(card.number, " ending ")}, ${status}${note}`;
      }}
      label="Your credit cards"
      noun="Card"
      renderFront={(card) => <PaymentCard card={creditCardFace(card)} kind="Credit" />}
      renderBack={(card, revealed, flipBack) => <CardBack face={creditCardFace(card)} details={revealed} onFlipBack={flipBack} />}
      renderCaption={(card, selected) => {
        const dues = cardDues(card, today);
        const overdue = dues.tone === "overdue";
        return (
          <span className="mt-2.5 block space-y-0.5 px-1 text-xs">
            <span className="flex items-center justify-between gap-2">
              <span className={cn("truncate font-medium", !selected && "text-muted-foreground")}>{card.nickname}</span>
              <span className={cn("shrink-0 font-medium", duesClass(dues.tone, dues.kind === "clear"))}>
                {dues.kind === "clear" ? (
                  duesWord(dues, false)
                ) : (
                  <>
                    <span className="font-mono tabular-nums">{amount(dues.amount, showAmounts)}</span> {duesWord(dues, overdue)}
                  </>
                )}
              </span>
            </span>
            {dues.note && (
              <span className="flex items-center justify-between gap-2 text-muted-foreground">
                <span className="truncate">{dues.note}</span>
                {dues.autopay && (
                  <span className="flex shrink-0 items-center gap-1 text-info">
                    <Repeat className="size-3.5" aria-hidden />
                    Autopay
                  </span>
                )}
              </span>
            )}
          </span>
        );
      }}
    />
  );
}
