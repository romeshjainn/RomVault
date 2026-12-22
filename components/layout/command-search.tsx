"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Copy, Eye, EyeOff, Keyboard, Lock, Moon, ReceiptText, Search, Sun, type LucideIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { allNavItems, settingsItem } from "@/lib/nav";
import { copyText } from "@/lib/use-copy";
import { refKey } from "@/lib/relations";
import { settingsSections } from "@/components/settings/settings-sections";
import { useItemMeta, useVault } from "@/lib/vault-store";
import { getRecentItems } from "@/lib/selectors";
import { formatRelative } from "@/lib/format";
import { reminderHref, reminderWhen } from "@/lib/important-dates";
import { useVaultSession } from "@/lib/vault/session-provider";
import { useIsDesktop } from "@/lib/use-media-query";
import { useModifierLabel } from "@/lib/use-apple-platform";
import { countResults, normalizeSearch, searchTokens, searchVault } from "@/components/layout/vault-search";
import { KeyboardShortcutsDialog } from "@/components/layout/keyboard-shortcuts-dialog";
import { Button } from "@/components/ui/button";
import { usePrivacyMask } from "@/components/common/use-privacy-mask";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

const addActions = allNavItems.filter((item) => item.addLabel);

function matchesLabel(label: string, tokens: string[]) {
  const text = normalizeSearch(label);
  return tokens.every((token) => text.includes(token));
}

const settingsLinks = settingsSections.map((section) => ({ ...section, href: `${settingsItem.href}/${section.id}`, label: `Settings: ${section.label}` }));

const COPY_LIMIT = 3;
const itemClass = "min-h-11 gap-3 md:min-h-10";
const REMINDER_LIMIT = 5;
const reminderTint = "text-cat-bill";

function ItemChip({ icon: Icon, tint }: { icon: LucideIcon; tint: string }) {
  return (
    <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-md bg-current/10", tint)}>
      <Icon className="size-4" aria-hidden />
    </span>
  );
}

export function CommandSearch({ className }: { className?: string }) {
  const router = useRouter();
  const state = useVault();
  const meta = useItemMeta();
  const modifier = useModifierLabel();
  const isDesktop = useIsDesktop();
  const { lock } = useVaultSession();
  const [masked, toggleMask] = usePrivacyMask();
  const { resolvedTheme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) setQuery("");
  };

  const go = (href: string) => {
    changeOpen(false);
    router.push(href);
  };

  const tokens = searchTokens(query);
  const searching = tokens.length > 0;
  const groups = open && searching ? searchVault(state, query, { masked }) : [];
  const recent = open && !searching ? getRecentItems(state, meta, 5) : [];
  const navMatches = searching ? allNavItems.filter((item) => matchesLabel(item.label, tokens)) : allNavItems;
  const settingMatches = searching ? settingsLinks.filter((item) => matchesLabel(`${item.label} ${item.description}`, tokens)) : [];
  const passwordKeys = new Set(groups.find((group) => group.collection === "credentials")?.results.map((result) => result.key));
  const copyable = state.credentials
    .filter((credential) => credential.password && passwordKeys.has(refKey({ collection: "credentials", id: credential.id })))
    .slice(0, COPY_LIMIT);
  const addMatches = searching ? addActions.filter((item) => matchesLabel(item.addLabel ?? "", tokens)) : addActions;
  const reminders = searching
    ? state.reminders.filter((reminder) => matchesLabel(reminder.title, tokens)).slice(0, REMINDER_LIMIT)
    : [];
  const dark = resolvedTheme === "dark";
  const actions = [
    { id: "lock", label: "Lock vault", icon: Lock, run: () => lock() },
    { id: "theme", label: dark ? "Switch to light theme" : "Switch to dark theme", icon: dark ? Sun : Moon, run: () => setTheme(dark ? "light" : "dark") },
    {
      id: "privacy",
      label: masked ? "Show sensitive values" : "Hide sensitive values",
      icon: masked ? Eye : EyeOff,
      run: () => {
        toggleMask();
        toast(masked ? "Sensitive values shown until Vault locks" : "Sensitive values hidden");
      },
    },
    ...(isDesktop ? [{ id: "shortcuts", label: "Keyboard shortcuts", icon: Keyboard, run: () => setShortcutsOpen(true) }] : []),
  ];
  const actionMatches = searching ? actions.filter((action) => matchesLabel(action.label, tokens)) : actions;
  const total = countResults(groups) + reminders.length;

  const run = (action: () => void) => {
    changeOpen(false);
    action();
  };

  const copyPassword = async (id: string) => {
    const full = await state.actions.reveal("credentials", id).catch(() => null);
    if (!full?.password) {
      toast.error("Couldn't open the password", { description: "Unlock your vault and try again." });
      return;
    }
    await copyText(full.password, "Password");
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "hidden h-10 items-center gap-2.5 rounded-xl border border-transparent bg-muted/60 pr-2.5 pl-3.5 text-sm text-muted-foreground outline-none transition-colors duration-150 hover:bg-muted focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 md:flex",
          className,
        )}
      >
        <Search className="size-4 shrink-0" aria-hidden />
        <span className="flex-1 text-left">Search your vault</span>
        <kbd className="rounded-md border bg-background px-1.5 font-mono text-xs leading-5">{modifier}K</kbd>
      </button>

      <Button
        variant="ghost"
        size="icon"
        onClick={() => setOpen(true)}
        className="size-11 text-muted-foreground md:hidden"
        aria-label="Search vault"
      >
        <Search className="size-5" aria-hidden />
      </Button>

      <CommandDialog
        open={open}
        onOpenChange={changeOpen}
        title="Search your vault"
        description="Find items, bills and dates, or run an action like locking the vault"
        className="top-4 max-w-[calc(100%-2rem)] sm:max-w-lg md:top-1/4"
      >
        <Command shouldFilter={false} loop>
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder="Search names, tags, notes, numbers…"
            aria-label="Search your vault"
            className="h-9 text-base md:text-sm"
          />
          <p className="sr-only" role="status" aria-live="polite">
            {searching ? (total === 0 ? "No matching items" : `${total} matching ${total === 1 ? "item" : "items"}`) : ""}
          </p>
          <CommandList className="max-h-[60dvh] md:max-h-96">
            <CommandEmpty className="px-4 py-8 text-center text-sm text-muted-foreground">
              No results for <span className="font-medium text-foreground">“{query.trim()}”</span>
              <span className="mt-1 block text-xs">Try a name, tag, bank, last four digits or a word from a note.</span>
            </CommandEmpty>
            {recent.length > 0 && (
              <CommandGroup heading="Recent">
                {recent.map((item) => (
                  <CommandItem key={item.id} value={`recent:${item.id}`} onSelect={() => go(item.href)} className={itemClass}>
                    <ItemChip icon={item.icon} tint={item.tint} />
                    <span className="flex min-w-0 flex-1 flex-col leading-tight">
                      <span className="truncate text-sm font-medium">{item.title}</span>
                      <span className="truncate text-xs text-muted-foreground">{item.section}</span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{formatRelative(item.at)}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {groups.map((group) => (
              <CommandGroup key={group.collection} heading={group.heading}>
                {group.results.map((result) => (
                  <CommandItem key={result.key} value={result.key} onSelect={() => go(result.href)} className={itemClass}>
                    <ItemChip icon={result.icon} tint={result.tint} />
                    <span className="flex min-w-0 flex-1 flex-col leading-tight">
                      <span className="truncate text-sm font-medium">{result.title}</span>
                      <span className="truncate text-xs text-muted-foreground">{result.match ?? result.subtitle}</span>
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
            {copyable.length > 0 && (
              <CommandGroup heading="Copy password">
                {copyable.map((credential) => (
                  <CommandItem key={credential.id} value={`copy:${credential.id}`} onSelect={() => run(() => void copyPassword(credential.id))} className={itemClass}>
                    <ItemChip icon={Copy} tint="text-cat-password" />
                    <span className="flex min-w-0 flex-1 flex-col leading-tight">
                      <span className="truncate text-sm font-medium">{credential.name}</span>
                      <span className="truncate text-xs text-muted-foreground">{credential.username}</span>
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {reminders.length > 0 && (
              <CommandGroup heading="Bills & dates">
                {reminders.map((reminder) => (
                  <CommandItem key={reminder.id} value={`reminder:${reminder.id}`} onSelect={() => go(reminderHref(reminder.id))} className={itemClass}>
                    <ItemChip icon={reminder.bill ? ReceiptText : CalendarClock} tint={reminderTint} />
                    <span className="flex min-w-0 flex-1 flex-col leading-tight">
                      <span className="truncate text-sm font-medium">{reminder.title}</span>
                      <span className="truncate text-xs text-muted-foreground tabular-nums">{reminderWhen(reminder)}</span>
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {addMatches.length > 0 && (
              <CommandGroup heading="Add">
                {addMatches.map((item) => (
                  <CommandItem key={item.href} value={`add:${item.href}`} onSelect={() => go(`${item.href}?new=1`)} className={itemClass}>
                    <ItemChip icon={item.icon} tint={item.tint} />
                    <span className="truncate text-sm">{item.addLabel}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {navMatches.length > 0 && (
              <CommandGroup heading="Go to">
                {navMatches.map((item) => (
                  <CommandItem key={item.href} value={`nav:${item.href}`} onSelect={() => go(item.href)} className={itemClass}>
                    <ItemChip icon={item.icon} tint={item.tint} />
                    <span className="truncate text-sm">{item.label}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {settingMatches.length > 0 && (
              <CommandGroup heading="Settings">
                {settingMatches.map((item) => (
                  <CommandItem key={item.href} value={`setting:${item.id}`} onSelect={() => go(item.href)} className={itemClass}>
                    <ItemChip icon={item.icon} tint={item.tint} />
                    <span className="truncate text-sm">{item.label}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {actionMatches.length > 0 && (
              <CommandGroup heading="Actions">
                {actionMatches.map((action) => (
                  <CommandItem key={action.id} value={`action:${action.id}`} onSelect={() => run(action.run)} className={itemClass}>
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                      <action.icon className="size-4" aria-hidden />
                    </span>
                    <span className="truncate text-sm">{action.label}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </CommandDialog>
      <KeyboardShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </>
  );
}
