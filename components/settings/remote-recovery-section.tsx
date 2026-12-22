"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { LifeBuoy } from "lucide-react";
import { cn } from "@/lib/utils";
import { getRemoteRecoveryStatus, removeRemoteRecovery, type RemoteRecoveryStatus } from "@/app/(app)/settings/recovery-actions";
import { useVaultSession } from "@/lib/vault/session-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDeleteDialog } from "@/components/common/confirm-delete-dialog";
import { RemoteRecoveryDialog } from "@/components/settings/remote-recovery-dialog";
import { SettingRow } from "@/components/settings/setting-row";
import { SettingsGroup } from "@/components/settings/settings-group";

type Overlay = "setup" | "remove";

const LOCK_LABELS = { open: "On", locked: "Locked for now" } as const;

export function RemoteRecoverySection() {
  const { status: vaultStatus } = useVaultSession();
  const unlocked = vaultStatus === "unlocked";
  const [state, setState] = useState<RemoteRecoveryStatus | null>(null);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const close = (open: boolean) => !open && setOverlay(null);

  const [version, setVersion] = useState(0);
  const load = () => setVersion((value) => value + 1);

  useEffect(() => {
    let active = true;
    getRemoteRecoveryStatus()
      .catch((): RemoteRecoveryStatus => ({ status: "unavailable" }))
      .then((next) => {
        if (active) setState(next);
      });
    return () => {
      active = false;
    };
  }, [version]);

  const configured = state?.status === "configured" ? state : null;
  const available = configured !== null || (state?.status === "not-configured" && state.available);

  async function remove() {
    setOverlay(null);
    const result = await removeRemoteRecovery();
    if (result.status === "error") toast.error(result.message);
    else toast.success("Remote recovery turned off");
    load();
  }

  let description = "Checking…";
  if (state?.status === "unavailable") description = "Couldn't load remote recovery. Reload to try again.";
  else if (state?.status === "not-configured" && !state.available) description = "Not available: this server isn't set up for it yet.";
  else if (state?.status === "not-configured") description = "Not set up. Without it, a forgotten master password needs your recovery key.";
  else if (configured) description = `Last changed ${new Date(configured.updatedAt).toLocaleDateString(undefined, { dateStyle: "medium" })}.`;

  return (
    <>
      <SettingsGroup title="Remote recovery" description="Reset a forgotten master password from any browser with questions only you can answer.">
        <SettingRow label={configured ? "Questions saved" : "Questions"} description={description}>
          <div className="flex flex-wrap items-center gap-2">
            {configured && (
              <Badge
                variant="outline"
                className={cn(
                  configured.lock === "open" ? "border-success/25 bg-success/10 text-success" : "border-warning/25 bg-warning/10 text-warning",
                )}
              >
                {LOCK_LABELS[configured.lock]}
              </Badge>
            )}
            <Button variant="outline" className="h-11 gap-1.5 md:h-8" disabled={!unlocked || !available} onClick={() => setOverlay("setup")}>
              <LifeBuoy aria-hidden />
              {configured ? "Change" : "Set up"}
            </Button>
          </div>
        </SettingRow>
        {configured && (
          <>
            <div className="space-y-2 px-4 py-3.5 md:px-5">
              <p className="text-sm font-medium">How to start recovery</p>
              <p className="text-xs/5 text-muted-foreground">{configured.howTo}</p>
              <ol className="list-decimal space-y-0.5 pl-5 text-xs/5 text-muted-foreground">
                {configured.prompts.map((prompt) => (
                  <li key={prompt}>{prompt}</li>
                ))}
              </ol>
            </div>
            <SettingRow label="Turn off" description="Questions stop working. Your recovery key still does.">
              <Button variant="outline" className="h-11 md:h-8" disabled={!unlocked} onClick={() => setOverlay("remove")}>
                Turn off
              </Button>
            </SettingRow>
          </>
        )}
      </SettingsGroup>

      <RemoteRecoveryDialog
        open={overlay === "setup"}
        onOpenChange={close}
        onSaved={() => {
          setOverlay(null);
          toast.success("Remote recovery saved");
          load();
        }}
      />
      <ConfirmDeleteDialog
        open={overlay === "remove"}
        onOpenChange={close}
        title="Turn off remote recovery?"
        description="You won't be able to reset your master password by answering questions."
        confirmLabel="Turn off"
        onConfirm={() => void remove()}
      />
    </>
  );
}
