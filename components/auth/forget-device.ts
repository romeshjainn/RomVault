import { wipeDeviceData } from "@/components/account/wipe-device-data";
import { markSigningOut } from "@/lib/auth/session-signal";
import type { SyncEngine } from "@/lib/sync/engine";

function clearSessionCookies() {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  for (const part of document.cookie.split(";")) {
    const name = part.split("=")[0].trim();
    if (/^sb-.+-auth-token/.test(name)) document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
  }
}

export async function forgetDevice({
  userId,
  engine,
  lockAndWipe,
}: {
  userId: string;
  engine: Pick<SyncEngine, "stop"> | null;
  lockAndWipe: () => Promise<void>;
}): Promise<void> {
  markSigningOut();
  try {
    clearSessionCookies();
    await engine?.stop().catch(() => undefined);
    await lockAndWipe().catch(() => undefined);
    await wipeDeviceData({ userId, engine: null });
  } finally {
    markSigningOut(false);
  }
}
