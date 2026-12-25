"use client";

import { useState } from "react";
import { Check, Copy, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/haptics";
import { useAutoHide } from "@/lib/use-auto-hide";
import { useCopy } from "@/lib/use-copy";
import { Button } from "@/components/ui/button";
import { StrengthMeter } from "@/components/passwords/strength-meter";

type PasswordFieldProps = {
  password: string;
  reveal: () => Promise<string | null | undefined>;
  onCopied: () => void;
};

const iconButton = "size-11 shrink-0 text-muted-foreground hover:text-foreground md:size-8";

export function PasswordField({ password, reveal, onCopied }: PasswordFieldProps) {
  const [plain, setPlain] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const revealed = plain !== null;
  useAutoHide(revealed, () => setPlain(null));
  const { copied, copy } = useCopy();

  async function load() {
    if (!password) return null;
    const full = await reveal().catch(() => null);
    if (full) return full;
    toast.error("Couldn't open the password", { description: "Unlock your vault and try again." });
    return null;
  }

  async function toggle() {
    if (busy) return;
    if (revealed) return setPlain(null);
    setBusy(true);
    const full = await load();
    setBusy(false);
    if (full !== null && document.visibilityState !== "hidden") setPlain(full);
  }

  async function copyPassword() {
    if (busy) return;
    setBusy(true);
    const full = await load();
    setBusy(false);
    if (full === null || !(await copy(full, "password"))) return;
    haptic("success");
    onCopied();
  }

  return (
    <div className="space-y-2 py-2">
      <div className="flex min-h-12 items-center gap-1">
        <div className="min-w-0 flex-1 pr-2">
          <dt className="text-xs text-muted-foreground">Password</dt>
          <dd
            key={String(revealed)}
            className="mt-0.5 truncate font-mono text-sm font-medium tabular-nums motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200"
          >
            {plain ?? "••••••••••••"}
          </dd>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-pressed={revealed}
          aria-label={revealed ? "Hide password" : "Show password"}
          disabled={busy}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => void toggle()}
          className={cn(iconButton, "active:not-aria-[haspopup]:translate-y-0")}
        >
          {revealed ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Copy password"
          disabled={busy}
          onClick={() => void copyPassword()}
          className={cn(iconButton, copied && "text-success hover:text-success")}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        </Button>
      </div>
      <dd className="h-5 pb-1">{plain !== null && <StrengthMeter password={plain} />}</dd>
    </div>
  );
}
