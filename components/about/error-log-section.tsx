"use client";

import { useEffect, useState } from "react";
import { Copy, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { clearErrors, formatEntryForCopy, listErrors, subscribeErrorLog, type ErrorLogEntry } from "@/lib/diagnostics/error-log";
import { formatDateTime } from "@/lib/format";
import { copyText } from "@/lib/use-copy";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDeleteDialog } from "@/components/common/confirm-delete-dialog";
import { DetailOverlay } from "@/components/common/detail-overlay";
import { SettingsGroup } from "@/components/settings/settings-group";

export function ErrorLogSection({ onCountChange }: { onCountChange?: (count: number) => void }) {
  const [entries, setEntries] = useState<ErrorLogEntry[] | null>(null);
  const [open, setOpen] = useState<ErrorLogEntry | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    const refresh = () => void listErrors().then(setEntries);
    refresh();
    return subscribeErrorLog(refresh);
  }, []);

  const count = entries?.length ?? 0;
  useEffect(() => {
    onCountChange?.(count);
  }, [count, onCountChange]);

  async function clearAll() {
    const ok = await clearErrors();
    if (ok) {
      setEntries([]);
      toast.success("Error log cleared");
    } else toast.error("Couldn't clear the error log");
  }

  async function copyAll() {
    if (!entries?.length) return;
    await copyText(entries.map(formatEntryForCopy).join("\n\n---\n\n"), "error log", { clearAfterMs: null });
  }

  return (
    <SettingsGroup title="Error log" description="Errors only, stored on this device. Passwords, keys, numbers, emails and amounts are removed before saving. Keeps the latest 500.">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-5">
        <p className="text-xs/5 text-muted-foreground">{entries === null ? "Loading" : `${entries.length} ${entries.length === 1 ? "error" : "errors"}`}</p>
        <div className="flex gap-2">
          <Button variant="outline" className="h-11 px-4 md:h-10" disabled={!entries?.length} onClick={() => void copyAll()}>
            <Copy aria-hidden />
            Copy all
          </Button>
          <Button variant="outline" className="h-11 px-4 md:h-10" disabled={!entries?.length} onClick={() => setConfirmClear(true)}>
            <Trash2 aria-hidden />
            Clear all
          </Button>
        </div>
      </div>
      {entries !== null && entries.length === 0 && <p className="px-4 py-4 text-sm text-muted-foreground md:px-5">No errors recorded</p>}
      {entries?.map((entry) => (
        <button key={entry.id} type="button" onClick={() => setOpen(entry)} className="flex min-h-14 w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-subtle md:px-5">
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">{entry.message}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {entry.source} · <span className="tabular-nums">{formatDateTime(entry.at)}</span>
            </span>
          </span>
          {entry.count > 1 && <Badge variant="secondary" className="shrink-0 tabular-nums">{entry.count}x</Badge>}
        </button>
      ))}

      <DetailOverlay
        open={open !== null}
        onOpenChange={(next) => !next && setOpen(null)}
        title="Error details"
        description={open ? `${open.source} · ${formatDateTime(open.at)}` : undefined}
        footer={
          open && (
            <Button variant="outline" className="h-11 flex-1 md:h-9" onClick={() => void copyText(formatEntryForCopy(open), "error", { clearAfterMs: null })}>
              <Copy aria-hidden />
              Copy
            </Button>
          )
        }
      >
        {open && (
          <div className="space-y-3">
            <p className="break-words text-sm">{open.message}</p>
            <p className="text-xs text-muted-foreground">
              Version <span className="font-mono tabular-nums">{open.version}</span> · seen <span className="tabular-nums">{open.count}</span> {open.count === 1 ? "time" : "times"}
            </p>
            {open.stack && <pre className="whitespace-pre-wrap break-words rounded-lg border bg-subtle p-3 font-mono text-xs/5">{open.stack}</pre>}
          </div>
        )}
      </DetailOverlay>

      <ConfirmDeleteDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title="Clear the error log?"
        description="This removes every recorded error from this device. It can't be undone."
        confirmLabel="Clear all"
        onConfirm={() => void clearAll()}
      />
    </SettingsGroup>
  );
}
