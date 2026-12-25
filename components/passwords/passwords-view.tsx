"use client";

import { SectionHeading } from "@/components/common/section-heading";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Plus, SearchX, Wand2 } from "lucide-react";
import { toast } from "sonner";
import type { Credential } from "@/lib/types";
import { plural } from "@/lib/format";
import { byId } from "@/lib/selectors";
import { haptic } from "@/lib/haptics";
import { useVault, useTrackAccess } from "@/lib/vault-store";
import { getPasswordHealth, healthIssues, type HealthIssue } from "@/lib/password-health";
import { securityScore } from "@/lib/security-score";
import {
  categoryIds,
  credentialCategories,
  groupByPlatform,
  matchesQuery,
  sortCredentials,
  type CredentialSort,
  type PlatformGroup,
  safeHref,
  touched,
  MISSING_LINK_MS,
} from "@/lib/credentials";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { credentialColumns } from "@/components/passwords/credential-columns";
import { EmptyState } from "@/components/common/empty-state";
import { FormOverlay } from "@/components/common/form-overlay";
import { toastWithUndo } from "@/components/common/undo-toast";
import { PasswordsToolbar, type PasswordFilter } from "@/components/passwords/passwords-toolbar";
import { CredentialRow } from "@/components/passwords/credential-row";
import { CredentialRowMenu } from "@/components/passwords/credential-row-menu";
import { CredentialGroup } from "@/components/passwords/credential-group";
import { CredentialDetail } from "@/components/passwords/credential-detail";
import { CredentialForm, CREDENTIAL_FORM_ID } from "@/components/passwords/credential-form";
import { GeneratorDialog } from "@/components/passwords/generator-dialog";
import { PasswordHealthPanel } from "@/components/passwords/password-health-panel";


const issueLabels: Record<HealthIssue, string> = { weak: "Weak", reused: "Reused", old: "Older than a year" };

function isHealthIssue(filter: PasswordFilter): filter is HealthIssue {
  return filter === "weak" || filter === "reused" || filter === "old";
}
const OVERLAY_EXIT_MS = 200;

type PasswordsViewProps = { initialId?: string; startAdding?: boolean; initialFilter?: PasswordFilter };

function ListSection({ title, meta, children }: { title: string; meta?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1">
      <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10 flex items-baseline justify-between gap-3 bg-background py-2 md:top-16">
        <SectionHeading level={3}>{title}</SectionHeading>
        {meta && <p className="text-xs text-muted-foreground">{meta}</p>}
      </div>
      <div className="overflow-hidden rounded-xl border bg-card shadow-card">
        <div aria-hidden className={cn("border-b py-2 text-xs font-medium text-muted-foreground max-md:hidden", credentialColumns.row)}>
          <span className={credentialColumns.mark} />
          <span className={credentialColumns.name}>Name</span>
          <span className={credentialColumns.username}>Username</span>
          <span className={credentialColumns.website}>Website</span>
          <span className={credentialColumns.health}>Health</span>
          <span className={credentialColumns.lastUsed}>Last used</span>
          <span className={credentialColumns.actions}>Actions</span>
        </div>
        <ul className="list-in divide-y">{children}</ul>
      </div>
    </section>
  );
}

export function PasswordsView({ initialId, startAdding = false, initialFilter }: PasswordsViewProps) {
  const { credentials, contacts, actions } = useVault();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<PasswordFilter>(initialFilter ?? "all");
  const [sort, setSort] = useState<CredentialSort>("name");
  const [selectedId, setSelectedId] = useState<string | undefined>(initialId);
  const [detailOpen, setDetailOpen] = useState(Boolean(initialId && byId(credentials, initialId)));
  const [formOpen, setFormOpen] = useState(startAdding);
  const [editingId, setEditingId] = useState<string | undefined>();
  const [returnToDetail, setReturnToDetail] = useState(false);
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [generated, setGenerated] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [prevLink, setPrevLink] = useState({ initialId, startAdding, initialFilter });
  const [shown, setShown] = useState<Credential | undefined>();
  const [changingPassword, setChangingPassword] = useState(false);
  const [pendingId, setPendingId] = useState(initialId && !byId(credentials, initialId) ? initialId : undefined);

  if (prevLink.initialId !== initialId || prevLink.startAdding !== startAdding || prevLink.initialFilter !== initialFilter) {
    setPrevLink({ initialId, startAdding, initialFilter });
    if (initialFilter && initialFilter !== prevLink.initialFilter) setFilter(initialFilter);
    if (initialId && initialId !== prevLink.initialId) {
      if (byId(credentials, initialId)) {
        setSelectedId(initialId);
        setDetailOpen(true);
        setPendingId(undefined);
      } else setPendingId(initialId);
    }
    if (startAdding && !prevLink.startAdding) {
      setEditingId(undefined);
      setChangingPassword(false);
      setReturnToDetail(false);
      setFormOpen(true);
    }
  }

  if (pendingId && byId(credentials, pendingId)) {
    setPendingId(undefined);
    setSelectedId(pendingId);
    setFormOpen(false);
    setDetailOpen(true);
  }

  const router = useRouter();
  useEffect(() => {
    if (!pendingId) return;
    const timer = window.setTimeout(() => {
      setPendingId(undefined);
      toast.error("That password isn't in your vault anymore");
    }, MISSING_LINK_MS);
    return () => window.clearTimeout(timer);
  }, [pendingId]);

  const linkConsumed = Boolean(initialId || startAdding || initialFilter) && !detailOpen && !formOpen && !pendingId;
  useEffect(() => {
    if (linkConsumed) router.replace("/passwords", { scroll: false });
  }, [linkConsumed, router]);

  const health = useMemo(() => getPasswordHealth(credentials), [credentials]);
  const score = useMemo(() => securityScore({ credentials }), [credentials]);
  const selected = byId(credentials, selectedId);
  useTrackAccess("credentials", selected?.id, detailOpen);
  if (selected && selected !== shown) setShown(selected);
  const editing = byId(credentials, editingId);

  const counts = useMemo(() => {
    const result = { all: credentials.length, attention: health.attention, weak: health.weak, reused: health.reused, old: health.old } as Record<PasswordFilter, number>;
    categoryIds.forEach((id) => (result[id] = 0));
    credentials.forEach((c) => result[c.category]++);
    return result;
  }, [credentials, health]);

  const q = query.trim().toLowerCase();
  const filtering = Boolean(q) || filter !== "all";
  const results = credentials.filter((c) => {
    const h = health.byId.get(c.id);
    const issues = healthIssues(h);
    const inFilter =
      filter === "all" || (filter === "attention" ? issues.length > 0 : isHealthIssue(filter) ? issues.includes(filter) : c.category === filter);
    return inFilter && matchesQuery(c, q);
  });
  const pinned = sortCredentials(
    credentials.filter((c) => c.favorite),
    sort
  );
  const unpinned = credentials.filter((c) => !c.favorite);

  function touch(credential: Credential) {
    const current = byId(credentials, credential.id) ?? credential;
    actions.save("credentials", touched(current));
  }

  function openDetail(credential: Credential) {
    setSelectedId(credential.id);
    setDetailOpen(true);
  }

  function openForm(credential?: Credential, fromDetail = false, changePassword = false) {
    setChangingPassword(changePassword);
    setEditingId(credential?.id);
    setReturnToDetail(fromDetail);
    setDetailOpen(false);
    setFormOpen(true);
  }

  function handleFormOpenChange(open: boolean) {
    setFormOpen(open);
    if (!open) setGenerated("");
    if (!open && returnToDetail) setDetailOpen(true);
  }

  function saveGenerated(password: string) {
    setGeneratorOpen(false);
    window.setTimeout(() => {
      setGenerated(password);
      openForm();
    }, OVERLAY_EXIT_MS);
  }

  function togglePin(credential: Credential) {
    actions.save("credentials", { ...credential, favorite: !credential.favorite });
    toast.success(credential.favorite ? `${credential.name} unpinned` : `${credential.name} pinned to top`);
  }

  function requestDelete(credential: Credential) {
    setDetailOpen(false);
    const undo = actions.remove("credentials", credential.id);
    toastWithUndo(`${credential.name} deleted`, undo);
  }

  function handleSave(credential: Credential) {
    actions.save("credentials", credential);
    haptic("success");
    const loginPage = safeHref(credential.url);
    if (changingPassword) {
      toast.success(`${credential.name} password updated`, {
        action: loginPage ? { label: "Open login page", onClick: () => window.open(loginPage, "_blank", "noopener,noreferrer") } : undefined,
      });
    } else toast.success(editing ? `${credential.name} saved` : `${credential.name} added`);
    if (!editing) setSelectedId(credential.id);
    handleFormOpenChange(false);
  }

  function changeQuery(value: string) {
    setQuery(value);
    setCollapsed(new Set());
  }

  function changeFilter(value: PasswordFilter) {
    setFilter(value);
    setCollapsed(new Set());
  }

  function resetFilters() {
    changeQuery("");
    setFilter("all");
  }

  function isGroupOpen(key: string) {
    return filtering ? !collapsed.has(key) : expanded.has(key);
  }

  function setGroupOpen(key: string, open: boolean) {
    const update = (set: Set<string>, add: boolean) => {
      const next = new Set(set);
      if (add) next.add(key);
      else next.delete(key);
      return next;
    };
    if (filtering) setCollapsed((set) => update(set, !open));
    else setExpanded((set) => update(set, open));
  }

  function groupHealth(group: PlatformGroup) {
    const items = group.credentials.map((c) => health.byId.get(c.id));
    return { weak: items.some((h) => h?.weak), reused: items.some((h) => h?.reused), old: items.some((h) => h?.old) };
  }

  function renderRow(credential: Credential, variant: "default" | "account" = "default") {
    return (
      <CredentialRow
        key={credential.id}
        variant={variant}
        credential={credential}
        health={health.byId.get(credential.id)}
        onOpen={() => openDetail(credential)}
        onPasswordCopied={() => touch(credential)}
        menu={
          <CredentialRowMenu
            credential={credential}
            onView={() => openDetail(credential)}
            onEdit={() => openForm(credential)}
            onTogglePin={() => togglePin(credential)}
            onOpenSite={() => touch(credential)}
            onDelete={() => requestDelete(credential)}
          />
        }
      />
    );
  }

  function renderGrouped(list: Credential[]) {
    return groupByPlatform(list, sort).map((item) =>
      "credentials" in item ? (
        <CredentialGroup
          key={item.key}
          group={item}
          health={groupHealth(item)}
          open={isGroupOpen(item.key)}
          onOpenChange={(open) => setGroupOpen(item.key, open)}
        >
          {item.credentials.map((credential) => renderRow(credential, "account"))}
        </CredentialGroup>
      ) : (
        renderRow(item)
      )
    );
  }

  const filterLabel =
    filter === "all"
      ? undefined
      : filter === "attention"
        ? "Needs attention"
        : isHealthIssue(filter)
          ? issueLabels[filter]
          : credentialCategories[filter].label;

  const overlays = (
    <>
      <FormOverlay
        open={formOpen}
        onOpenChange={handleFormOpenChange}
        title={editing ? `Edit ${editing.name}` : "Add password"}
        description={editing ? "Change only what you need." : "Enter the website and we'll suggest the name. Only a name and password are required."}
        formId={CREDENTIAL_FORM_ID}
        submitLabel={editing ? "Save changes" : "Add password"}
      >
        <CredentialForm key={editing?.id ?? `new-${generated}`} initialPassword={generated} changingPassword={changingPassword} credential={editing} contacts={contacts} credentials={credentials} onSave={handleSave} />
      </FormOverlay>
      <GeneratorDialog open={generatorOpen} onOpenChange={setGeneratorOpen} onSave={saveGenerated} />
      {shown && (
        <CredentialDetail
          credential={selected ?? shown}
          health={health.byId.get(shown.id)}
          open={detailOpen && Boolean(selected)}
          onOpenChange={setDetailOpen}
          onEdit={() => selected && openForm(selected, true)}
          onChangePassword={() => selected && openForm(selected, true, true)}
          onDelete={() => selected && requestDelete(selected)}
          onTogglePin={() => selected && togglePin(selected)}
          onUsed={() => selected && touch(selected)}
        />
      )}
    </>
  );

  if (credentials.length === 0) {
    return (
      <>
        <EmptyState
          icon={KeyRound}
          title="No passwords yet"
          description="Save a login once and its username and password are a tap away, masked until you need them."
        >
          <Button className="h-11 px-4 md:h-9" onClick={() => openForm()}>
            <Plus aria-hidden />
            Add password
          </Button>
          <Button variant="outline" className="h-11 bg-card px-4 md:h-9" onClick={() => setGeneratorOpen(true)}>
            <Wand2 aria-hidden />
            Generator
          </Button>
        </EmptyState>
        {overlays}
      </>
    );
  }

  return (
    <div className="space-y-6 md:space-y-8">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <SectionHeading>Passwords</SectionHeading>
            <p className="mt-0.5 text-sm text-muted-foreground">
              <span className="tabular-nums">{credentials.length}</span> saved
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" className="h-11 bg-card px-3 md:h-9" onClick={() => setGeneratorOpen(true)}>
              <Wand2 aria-hidden />
              Generate
            </Button>
            <Button className="max-md:hidden h-11 px-3 md:h-9" onClick={() => openForm()} aria-label="Add password">
              <Plus aria-hidden />
              <span className="hidden sm:inline">Add password</span>
            </Button>
          </div>
        </div>

        <PasswordHealthPanel
          health={health}
          score={score.score}
          label={score.label}
          active={isHealthIssue(filter) ? filter : undefined}
          onSelect={(issue) => changeFilter(filter === issue ? "all" : issue)}
        />

        <PasswordsToolbar
          query={query}
          onQueryChange={changeQuery}
          filter={filter}
          onFilterChange={changeFilter}
          counts={counts}
          sort={sort}
          onSortChange={setSort}
        />
      </div>

      {!filtering ? (
        <>
          {pinned.length > 0 && (
            <ListSection title="Pinned">{pinned.map((credential) => renderRow(credential))}</ListSection>
          )}
          {unpinned.length > 0 && (
            <ListSection title="All passwords" meta={sort === "name" ? "A–Z · same sites grouped" : "Recently used first · same sites grouped"}>
              {renderGrouped(unpinned)}
            </ListSection>
          )}
        </>
      ) : results.length > 0 ? (
        <ListSection title={filterLabel ?? "Results"} meta={plural(results.length, "login")}>
          {renderGrouped(results)}
        </ListSection>
      ) : (
        <EmptyState
          icon={SearchX}
          title={q ? `No logins match “${query.trim()}”` : `Nothing in ${filterLabel}`}
          description={
            (filter === "attention" || isHealthIssue(filter)) && !q
              ? "Every password is strong, unique and changed within the last year."
              : `${filterLabel ? `Nothing in ${filterLabel}. ` : ""}Try the site name, a username or an email.`
          }
        >
          <Button variant="outline" className="h-11 bg-card px-4 md:h-9" onClick={resetFilters}>
            Clear search and filters
          </Button>
        </EmptyState>
      )}

      {overlays}
    </div>
  );
}
