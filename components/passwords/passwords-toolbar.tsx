"use client";

import { FilterChip } from "@/components/common/filter-chip";
import { CalendarClock, Copy, ShieldAlert, type LucideIcon } from "lucide-react";
import type { HealthIssue } from "@/lib/password-health";
import type { CredentialCategory } from "@/lib/types";
import { categoryIds, credentialCategories, type CredentialSort } from "@/lib/credentials";
import { SearchField } from "@/components/common/search-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type PasswordFilter = CredentialCategory | "all" | "attention" | HealthIssue;

const issueChips: Record<HealthIssue, { label: string; icon: LucideIcon }> = {
  weak: { label: "Weak", icon: ShieldAlert },
  reused: { label: "Reused", icon: Copy },
  old: { label: "Older than a year", icon: CalendarClock },
};

type PasswordsToolbarProps = {
  query: string;
  onQueryChange: (query: string) => void;
  filter: PasswordFilter;
  onFilterChange: (filter: PasswordFilter) => void;
  counts: Record<PasswordFilter, number>;
  sort: CredentialSort;
  onSortChange: (sort: CredentialSort) => void;
};

const sortLabels: Record<CredentialSort, string> = { name: "Name", lastUsed: "Last used" };

export function PasswordsToolbar({ query, onQueryChange, filter, onFilterChange, counts, sort, onSortChange }: PasswordsToolbarProps) {
  const chips: { id: PasswordFilter; label: string; icon?: LucideIcon }[] = [
    { id: "all", label: "All" },
    ...(counts.attention > 0 || filter === "attention" ? [{ id: "attention" as const, label: "Needs attention", icon: ShieldAlert }] : []),
    ...(filter === "weak" || filter === "reused" || filter === "old" ? [{ id: filter, ...issueChips[filter] }] : []),
    ...categoryIds
      .filter((id) => counts[id] > 0 || filter === id)
      .map((id) => ({ id, label: credentialCategories[id].label, icon: credentialCategories[id].icon })),
  ];

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <SearchField
          shortcut
          value={query}
          onValueChange={onQueryChange}
          placeholder="Search logins…"
          aria-label="Search passwords"
          containerClassName="min-w-0 flex-1"
        />
        <Select value={sort} onValueChange={(value) => onSortChange(value as CredentialSort)}>
          <SelectTrigger aria-label="Sort logins" className="h-11! w-32 shrink-0 bg-card text-base md:h-9! md:w-36 md:text-sm">
            <span className="hidden text-muted-foreground sm:inline">Sort:</span>
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper" align="end">
            {(Object.keys(sortLabels) as CredentialSort[]).map((id) => (
              <SelectItem key={id} value={id}>
                {sortLabels[id]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div
        role="group"
        aria-label="Filter logins"
        className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0"
      >
        {chips.map((chip) => {
          const active = filter === chip.id;
          const Icon = chip.icon;
          return (
            <FilterChip key={chip.id} active={active} count={counts[chip.id]} onClick={() => onFilterChange(chip.id)}>
              {Icon && <Icon className="size-3.5" aria-hidden />}
              {chip.label}
            </FilterChip>
          );
        })}
      </div>
    </div>
  );
}
