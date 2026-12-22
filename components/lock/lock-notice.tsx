import { KeyRound, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import type { LockNotice as LockNoticeKind } from "@/lib/vault/session-core";

const CONTENT: Record<LockNoticeKind, { title: string; description: string; tone: "info" | "warning" }> = {
  password_changed: {
    title: "Master password changed",
    description: "Vault locked on every device. Unlock with your new master password.",
    tone: "info",
  },
  password_changed_elsewhere: {
    title: "Your Master Password was changed on another device",
    description:
      "Unlock with the new master password. If this wasn't you, change your master password and sign out other sessions.",
    tone: "warning",
  },
  keys_changed_elsewhere: {
    title: "Your vault keys changed on another device",
    description: "Your recovery key was replaced. Unlock with your master password to continue.",
    tone: "warning",
  },
  keys_changed_here: {
    title: "Biometric unlock is off",
    description: "You created a new recovery key on this device. Unlock with your master password, then turn biometrics back on in Settings.",
    tone: "info",
  },
};

export function LockNotice({ notice, className }: { notice: LockNoticeKind; className?: string }) {
  const { title, description, tone } = CONTENT[notice];
  const Icon = tone === "warning" ? ShieldAlert : KeyRound;
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left",
        tone === "warning" ? "border-warning/25 bg-warning/10" : "bg-subtle",
        className,
      )}
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", tone === "warning" ? "text-warning" : "text-muted-foreground")} aria-hidden />
      <div className="min-w-0">
        <p className="text-sm font-medium text-pretty">{title}</p>
        <p className="mt-0.5 text-xs/5 text-pretty text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}
