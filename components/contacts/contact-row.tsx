"use client";

import { Check, Copy } from "lucide-react";
import type { Contact } from "@/lib/types";
import { plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useCopy } from "@/lib/use-copy";
import { Button } from "@/components/ui/button";
import { ContactChip } from "@/components/contacts/contact-chip";
import { PrimaryMarker } from "@/components/contacts/primary-marker";
import { contactKinds } from "@/components/contacts/contact-kinds";

type ContactRowProps = { contact: Contact; usedBy: number; onOpen: () => void; menu?: React.ReactNode };

export function ContactRow({ contact, usedBy, onOpen, menu }: ContactRowProps) {
  const { copied, copy } = useCopy();
  const usage = usedBy > 0 ? `Used in ${plural(usedBy, "item")}` : "Not used yet";
  const noun = contactKinds[contact.kind].noun;
  const [address, ...domain] = contact.value.split("@");

  return (
    <li className="flex items-center gap-1 pr-2 transition-colors duration-150 hover:bg-muted/50 md:pr-3">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${contact.label} ${noun}, ${contact.value}`}
        className="flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-lg py-2.5 pl-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset md:pl-4"
      >
        <ContactChip kind={contact.kind} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className={cn("line-clamp-2 text-sm font-medium wrap-anywhere md:line-clamp-1", contact.kind === "phone" && "font-mono tabular-nums")}>{address}{domain.length > 0 && <><wbr />@{domain.join("@")}</>}</span>
            {contact.primary && <PrimaryMarker />}
          </span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
            {contact.label}
            <span className="md:hidden"> · {usage}</span>
          </span>
        </span>
        <span className="hidden shrink-0 text-xs text-muted-foreground md:block">
          {usage}
        </span>
      </button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Copy ${contact.label.toLowerCase()} ${noun}`}
        onClick={() => copy(contact.value, contactKinds[contact.kind].noun)}
        className={cn("size-11 shrink-0 text-muted-foreground hover:text-foreground md:size-8", copied && "text-success hover:text-success")}
      >
        {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      </Button>
      {menu}
    </li>
  );
}
