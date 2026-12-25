"use client";

import { ContactRowMenu } from "@/components/contacts/contact-row-menu";
import { useCopy } from "@/lib/use-copy";
import { MISSING_LINK_MS } from "@/lib/credentials";
import { SearchField } from "@/components/common/search-field";
import { SectionHeading } from "@/components/common/section-heading";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Contact as ContactIcon, Plus, SearchX } from "lucide-react";
import { toast } from "sonner";
import { haptic } from "@/lib/haptics";
import type { Contact, ContactKind } from "@/lib/types";
import { useVault, useTrackAccess } from "@/lib/vault-store";
import { contactUsage, isProfileContact } from "@/lib/selectors";
import { plural } from "@/lib/format";
import { relatedOf } from "@/lib/relations";
import { useRelationIndex } from "@/components/relations/use-relations";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/common/empty-state";
import { toastWithUndo } from "@/components/common/undo-toast";
import { SegmentedControl } from "@/components/common/segmented-control";
import { ContactGroup } from "@/components/contacts/contact-group";
import { ContactRow } from "@/components/contacts/contact-row";
import { ContactDetail } from "@/components/contacts/contact-detail";
import { ContactForm } from "@/components/contacts/contact-form";
import { contactKinds, digitsOf, sortContacts } from "@/components/contacts/contact-kinds";

type Filter = "all" | ContactKind;
type ContactsViewProps = { initialId?: string; startAdding?: boolean };

const kinds: ContactKind[] = ["email", "phone"];

export function ContactsView({ initialId, startAdding }: ContactsViewProps) {
  const vault = useVault();
  const { profile, actions } = vault;
  const contacts = useMemo(
    () => vault.contacts.map((c) => ({ ...c, primary: c.id === (c.kind === "email" ? profile.emailId : profile.phoneId) || undefined })),
    [vault.contacts, profile.emailId, profile.phoneId]
  );
  const linked = initialId && contacts.some((c) => c.id === initialId) ? initialId : null;

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(linked);
  const [detailOpen, setDetailOpen] = useState(Boolean(linked));
  const [formOpen, setFormOpen] = useState(Boolean(startAdding));
  const [formKey, setFormKey] = useState(0);
  const [editing, setEditing] = useState<Contact | undefined>();
  const [defaultKind, setDefaultKind] = useState<ContactKind>("email");
  const [prevLink, setPrevLink] = useState({ initialId, startAdding });
  const [pendingId, setPendingId] = useState(linked ? undefined : initialId);
  const [checklist, setChecklist] = useState<Record<string, ReadonlySet<string>>>({});

  if (prevLink.initialId !== initialId || prevLink.startAdding !== startAdding) {
    setPrevLink({ initialId, startAdding });
    if (linked) {
      setSelectedId(linked);
      setDetailOpen(true);
      setPendingId(undefined);
    } else if (initialId && initialId !== prevLink.initialId) {
      setPendingId(initialId);
    }
    if (startAdding) {
      setEditing(undefined);
      setFormKey((key) => key + 1);
      setFormOpen(true);
    }
  }

  const router = useRouter();
  const linkConsumed = Boolean(initialId || startAdding) && !detailOpen && !formOpen && !pendingId;
  useEffect(() => {
    if (linkConsumed) router.replace("/emails-mobile", { scroll: false });
  }, [linkConsumed, router]);

  useEffect(() => {
    if (!pendingId) return;
    const timer = window.setTimeout(() => {
      setPendingId(undefined);
      toast.error("That email or mobile number isn't in your vault anymore", { id: "missing-contact" });
    }, MISSING_LINK_MS);
    return () => window.clearTimeout(timer);
  }, [pendingId]);

  const usage = useMemo(() => new Map(contacts.map((c) => [c.id, contactUsage(vault, c)])), [vault, contacts]);
  const relationIndex = useRelationIndex();
  const usedByCount = (contact: Contact) =>
    relatedOf(relationIndex, { collection: "contacts", id: contact.id }).length + (isProfileContact(vault, contact.id) ? 1 : 0);

  const counts: Record<Filter, number> = {
    all: contacts.length,
    email: contacts.filter((c) => c.kind === "email").length,
    phone: contacts.filter((c) => c.kind === "phone").length,
  };

  const q = query.trim().toLowerCase();
  const qDigits = digitsOf(q);
  const matches = (c: Contact) =>
    !q ||
    [c.value, c.label, c.note ?? ""].some((v) => v.toLowerCase().includes(q)) ||
    (c.kind === "phone" && qDigits.length >= 3 && digitsOf(c.value).includes(qDigits));
  const visibleKinds = filter === "all" ? kinds : [filter];
  const groups = visibleKinds
    .map((kind) => ({ kind, items: sortContacts(contacts.filter((c) => c.kind === kind && matches(c))) }))
    .filter((group) => group.items.length > 0 || (!q && filter !== "all"));
  const resultCount = groups.reduce((sum, group) => sum + group.items.length, 0);

  if (pendingId && contacts.some((c) => c.id === pendingId)) {
    setPendingId(undefined);
    setSelectedId(pendingId);
    setDetailOpen(true);
  }

  const selected = contacts.find((c) => c.id === selectedId) ?? null;
  useTrackAccess("contacts", selected?.id, detailOpen);

  const { copy } = useCopy();

  function openDetail(contact: Contact) {
    setSelectedId(contact.id);
    setDetailOpen(true);
  }

  function openForm(contact?: Contact, kind: ContactKind = filter === "phone" ? "phone" : "email") {
    setEditing(contact);
    setDefaultKind(kind);
    setFormKey((key) => key + 1);
    setDetailOpen(false);
    setFormOpen(true);
  }

  function applyPrimary(contact: Contact) {
    vault.contacts
      .filter((c) => c.kind === contact.kind && c.id !== contact.id && c.primary)
      .forEach((c) => actions.save("contacts", { ...c, primary: undefined }));
    if (contact.kind === "email") actions.updateProfile({ emailId: contact.id });
    else if (profile.altPhoneId === contact.id) actions.updateProfile({ phoneId: contact.id, altPhoneId: profile.phoneId });
    else actions.updateProfile({ phoneId: contact.id });
  }

  function makePrimary(contact: Contact) {
    applyPrimary(contact);
    actions.save("contacts", { ...contact, primary: true });
    toast.success(`${contact.label} is now your primary ${contactKinds[contact.kind].short}`);
  }

  function submit(contact: Contact) {
    const isNew = !editing;
    if (contact.primary && !editing?.primary) applyPrimary(contact);
    actions.save("contacts", contact);
    setFormOpen(false);
    haptic("success");
    toast.success(`${contactKinds[contact.kind].label} ${isNew ? "added" : "saved"}`);
    if (isNew) setSelectedId(contact.id);
  }

  function toggleChecked(contactId: string, href: string, checked: boolean) {
    setChecklist((current) => {
      const next = new Set(current[contactId]);
      if (checked) next.add(href);
      else next.delete(href);
      return { ...current, [contactId]: next };
    });
  }

  function requestDelete(contact: Contact) {
    setDetailOpen(false);
    const uses = usage.get(contact.id) ?? [];
    const links = relatedOf(relationIndex, { collection: "contacts", id: contact.id }).filter((r) => r.linked && r.reasons.length === 0).length;
    const description = [
      uses.length > 0 && `Removed from ${uses.map((use) => use.label).join(", ")}`,
      links > 0 && `${plural(links, "linked item")} unlinked`,
    ]
      .filter(Boolean)
      .join(". ");
    const undo = actions.remove("contacts", contact.id);
    toastWithUndo(`${contact.label || contactKinds[contact.kind].label} deleted`, undo, description || undefined);
  }

  const overlays = (
    <>
      <ContactDetail
        contact={selected}
        onProfile={selected ? isProfileContact(vault, selected.id) : false}
        open={detailOpen && Boolean(selected)}
        onOpenChange={setDetailOpen}
        onEdit={() => selected && openForm(selected)}
        onMakePrimary={() => selected && makePrimary(selected)}
        onDelete={() => selected && requestDelete(selected)}
        checklist={
          selected
            ? {
                uses: usage.get(selected.id) ?? [],
                checked: checklist[selected.id] ?? new Set(),
                onCheckedChange: (href, checked) => toggleChecked(selected.id, href, checked),
              }
            : undefined
        }
      />
      <ContactForm
        key={formKey}
        open={formOpen}
        onOpenChange={setFormOpen}
        contact={editing}
        contacts={contacts}
        defaultKind={defaultKind}
        onSubmit={submit}
      />
    </>
  );

  if (contacts.length === 0) {
    return (
      <>
        <EmptyState
          icon={ContactIcon}
          title="No emails or mobile numbers yet"
          description="Save your email addresses and mobile numbers once, then reuse them for logins, bank accounts and your profile."
        >
          <Button className="h-11 md:h-9" onClick={() => openForm(undefined, "email")}>
            <Plus aria-hidden />
            Add email
          </Button>
          <Button variant="outline" className="h-11 bg-card md:h-9" onClick={() => openForm(undefined, "phone")}>
            <Plus aria-hidden />
            Add mobile number
          </Button>
        </EmptyState>
        {overlays}
      </>
    );
  }

  return (
    <div className="space-y-6 md:space-y-8">
      <div className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <SectionHeading>Emails & mobile numbers</SectionHeading>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {plural(counts.email, "email")} · {plural(counts.phone, "mobile number")}
            </p>
          </div>
          <Button className="max-md:hidden h-11 shrink-0 px-3 md:h-9" onClick={() => openForm()} aria-label="Add email or mobile number">
            <Plus aria-hidden />
            <span className="hidden sm:inline">Add email or mobile number</span>
            <span className="sm:hidden">Add</span>
          </Button>
        </div>

        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <SearchField
            shortcut
            value={query}
            onValueChange={setQuery}
            placeholder="Search by address, number or label"
            aria-label="Search emails and mobile numbers"
            containerClassName="md:flex-1"
          />
          <SegmentedControl
            label="Filter by type"
            value={filter}
            onValueChange={setFilter}
            options={[
              { value: "all", label: "All", count: counts.all },
              { value: "email", label: "Email", count: counts.email },
              { value: "phone", label: "Mobile", count: counts.phone },
            ]}
            className="flex w-full md:w-auto"
          />
        </div>
      </div>

      {q && resultCount === 0 ? (
        <EmptyState icon={SearchX} title={`No results for “${query.trim()}”`} description="Try part of the address, the last digits of a number or its label.">
          <Button variant="outline" className="h-11 bg-card md:h-9" onClick={() => setQuery("")}>
            Clear search
          </Button>
        </EmptyState>
      ) : (
        <div className="space-y-6">
          {q && (
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {plural(resultCount, "result")}
            </p>
          )}
          {groups.map(({ kind, items }) =>
            items.length > 0 ? (
              <ContactGroup key={kind} title={contactKinds[kind].group} meta={q ? undefined : "Primary first"}>
                {items.map((contact) => (
                  <ContactRow key={contact.id} contact={contact} usedBy={usedByCount(contact)}
                    onOpen={() => openDetail(contact)}
                    menu={
                      <ContactRowMenu
                        name={`${contact.label} ${contactKinds[contact.kind].noun}`}
                        onCopy={() => void copy(contact.value, contactKinds[contact.kind].noun)}
                        onMakePrimary={contact.primary ? undefined : () => makePrimary(contact)}
                        onEdit={() => openForm(contact)}
                        onDelete={isProfileContact(vault, contact.id) ? undefined : () => requestDelete(contact)}
                      />
                    }
                  />
                ))}
              </ContactGroup>
            ) : (
              <EmptyState
                key={kind}
                icon={contactKinds[kind].icon}
                title={`No ${contactKinds[kind].group.toLowerCase()} yet`}
                description={kind === "email" ? "Add the addresses you sign up and get alerts with." : "Add the numbers you get OTPs and calls on."}
              >
                <Button className="h-11 md:h-9" onClick={() => openForm(undefined, kind)}>
                  <Plus aria-hidden />
                  Add {contactKinds[kind].short}
                </Button>
              </EmptyState>
            )
          )}
        </div>
      )}
      {overlays}
    </div>
  );
}
