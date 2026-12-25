"use client";

import { useModifierLabel } from "@/lib/use-apple-platform";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type KeyboardShortcutsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

const shortcuts = [
  { key: "K", modified: true, label: "Search your vault and run actions" },
  { key: "/", modified: false, label: "Search this screen, or your vault if it has no search" },
  { key: "B", modified: true, label: "Expand or collapse the sidebar" },
];

export function KeyboardShortcutsDialog({ open, onOpenChange }: KeyboardShortcutsDialogProps) {
  const modifier = useModifierLabel();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>These work with a keyboard anywhere in Vault.</DialogDescription>
        </DialogHeader>
        <dl className="divide-y">
          {shortcuts.map((shortcut) => (
            <div key={shortcut.key} className="flex min-h-11 items-center justify-between gap-4 text-sm">
              <dt>{shortcut.label}</dt>
              <dd>
                <kbd className="rounded-md border bg-muted px-1.5 font-mono text-xs leading-5">
                  {shortcut.modified && modifier}
                  {shortcut.key}
                </kbd>
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
