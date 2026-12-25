"use client";

import Link from "next/link";
import { BadgeCheck, ChevronRight, Ellipsis, Info, Pencil, Trash2, UserRound } from "lucide-react";
import type { Contact } from "@/lib/types";
import type { ContactUsage } from "@/lib/selectors";
import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CopyField } from "@/components/common/copy-field";
import { DetailOverlay } from "@/components/common/detail-overlay";
import { DetailAccordion, DetailAccordionSection } from "@/components/common/detail-accordion";
import { ChangeChecklist } from "@/components/contacts/change-checklist";
import { ContactChip } from "@/components/contacts/contact-chip";
import { contactKinds } from "@/components/contacts/contact-kinds";
import { LinkedCredentials } from "@/components/contacts/linked-credentials";
import { RelatedItemsSection } from "@/components/relations/related-items-section";

type ContactDetailProps = {
  contact: Contact | null;
  onProfile: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: () => void;
  onMakePrimary: () => void;
  onDelete: () => void;
  checklist?: { uses: ContactUsage[]; checked: ReadonlySet<string>; onCheckedChange: (href: string, checked: boolean) => void };
};

function sentenceCase(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function ContactDetail({ contact, onProfile, open, onOpenChange, onEdit, onMakePrimary, onDelete, checklist }: ContactDetailProps) {
  if (!contact) return null;
  const kind = contactKinds[contact.kind];
  const status = contact.primary ? `Primary ${kind.short}` : `Secondary ${kind.short}`;

  return (
    <DetailOverlay
      open={open}
      onOpenChange={onOpenChange}
      header={<ContactChip kind={contact.kind} className="mb-2" />}
      title={contact.label}
      description={sentenceCase(kind.noun)}
      footer={
        <>
          <Button className="h-11 flex-1 md:h-9" onClick={onEdit}>
            <Pencil aria-hidden />
            Edit {kind.short}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label="More actions" className="size-11 bg-card md:size-9">
                <Ellipsis aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" side="top" className="w-60">
              <DropdownMenuItem disabled={contact.primary} onSelect={onMakePrimary} className="min-h-11 md:min-h-8">
                <BadgeCheck aria-hidden />
                {contact.primary ? "Already primary" : "Make primary"}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" disabled={onProfile} onSelect={onDelete} className="min-h-11 md:min-h-8">
                <Trash2 aria-hidden />
                Delete {kind.noun}
              </DropdownMenuItem>
              {onProfile && (
                <p className="flex gap-1.5 px-1.5 pt-1 pb-1.5 text-xs text-muted-foreground">
                  <Info className="mt-px size-3.5 shrink-0" aria-hidden />
                  {contact.kind === "email" ? "Change your profile email first" : "Change your profile mobile number first"}
                </p>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      }
    >
      <div className="space-y-6">
        <dl className="divide-y rounded-xl border bg-card px-4">
          <CopyField label={sentenceCase(kind.noun)} value={contact.value} mono={contact.kind === "phone"} />
          <div className="flex min-h-12 flex-col justify-center py-2">
            <dt className="text-xs text-muted-foreground">Status</dt>
            <dd className="mt-0.5 text-sm font-medium">{status}</dd>
          </div>
        </dl>

        {onProfile && (
          <Link
            href="/settings/profile"
            onClick={() => onOpenChange(false)}
            className="flex min-h-12 items-center gap-3 rounded-xl border bg-card px-4 py-2 text-sm outline-none transition-colors duration-150 hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <UserRound className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1 truncate">Shown on your profile</span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        )}

        <LinkedCredentials contact={contact} open={open} onNavigate={() => onOpenChange(false)} />

        <RelatedItemsSection item={{ collection: "contacts", id: contact.id }} title="Used in" onNavigate={() => onOpenChange(false)} />

        <DetailAccordion>
          {checklist && checklist.uses.length > 0 && (
            <ChangeChecklist kind={contact.kind} {...checklist} onNavigate={() => onOpenChange(false)} />
          )}
          <DetailAccordionSection value="details" title="More details" icon={Info} meta={contact.note ? "Note" : undefined}>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Note</dt>
                <dd className={contact.note ? "mt-0.5 whitespace-pre-line" : "mt-0.5 text-muted-foreground"}>{contact.note ?? "No note"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Added on</dt>
                <dd className="mt-0.5 font-mono tabular-nums">{formatDate(contact.addedOn)}</dd>
              </div>
            </dl>
          </DetailAccordionSection>
        </DetailAccordion>
      </div>
    </DetailOverlay>
  );
}
