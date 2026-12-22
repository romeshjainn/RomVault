"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { sanitizeNext } from "@/lib/auth/redirect";
import type { AuthFormState } from "@/lib/auth/form-state";
import { LOGIN_VERIFIER_RE, type LoginParams } from "@/lib/auth/login-verifier";
import { AUTH_MESSAGES, classifyPasswordError, LOGIN_PATHS } from "@/lib/auth/messages";
import { getLoginKdf, getVaultOwner, LOGIN_KDF_KEY } from "@/lib/auth/owner";
import { clearLocalSession, getLiveUser, recordSecurityEvent } from "@/lib/auth/server-session";
import { VaultSetupError } from "@/lib/auth/setup-error";
import { sessionIdFromAccessToken } from "@/lib/auth/session-check";
import { createLogger } from "@/lib/security/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import { getInitialPassword } from "@/lib/supabase/server-env";
import { createClient } from "@/lib/supabase/server";
import { issueTicket, matchesGate, TICKET_TTL_MS } from "@/lib/recovery/gate";
import { getRecoveryPepper, getRecoveryTimeZone, loadRecovery, RECOVERY_TICKET_COOKIE } from "@/lib/recovery/store";
import { authRateLimit, rememberSignInDevice } from "./_lib/auth-guard.server";
import { recordSignInRefusal } from "./_lib/sign-in-events";
import { runSetup, runSignIn, type OwnerLoginDeps, type OwnerLoginResult } from "./_lib/owner-login";

const log = createLogger("auth");

const ACCOUNT_EXISTS_CODES = new Set(["email_exists", "user_already_exists"]);

function deps(): OwnerLoginDeps {
  return {
    async owner() {
      try {
        return await getVaultOwner();
      } catch (error) {
        log.error("vault owner unavailable", { error });
        throw error;
      }
    },
    rateLimit: authRateLimit,
    initialPassword() {
      const initial = getInitialPassword();
      if (initial === null) log.error("INITIAL_PASSWORD is missing, too short or still a placeholder");
      return initial;
    },
    async signIn(owner, password) {
      const supabase = await createClient();
      const { data, error } = await supabase.auth.signInWithPassword({ email: owner.loginEmail, password });
      if (error) {
        const outcome = classifyPasswordError(error);
        if (outcome !== "wrong") log.error("sign-in failed", { code: error.code ?? "unknown", status: error.status ?? 0 });
        return outcome;
      }
      await rememberSignInDevice(owner);
      await recordSecurityEvent({ userId: data.user.id, kind: "signed_in", sessionId: sessionIdFromAccessToken(data.session.access_token) });
      return "ok";
    },
    async setPassword(owner, password, kdf) {
      const app_metadata = { [LOGIN_KDF_KEY]: kdf };
      const { auth } = createAdminClient();
      const { error } = owner.userId
        ? await auth.admin.updateUserById(owner.userId, { password, email_confirm: true, app_metadata })
        : await auth.admin.createUser({ email: owner.loginEmail, password, email_confirm: true, app_metadata });
      if (!error) return "ok";
      if (ACCOUNT_EXISTS_CODES.has(error.code ?? "")) return "already_set";
      if (error.code === "weak_password") return "weak";
      const current = await getVaultOwner().catch(() => null);
      if (current?.passwordSetAt) return "already_set";
      log.error("password setup failed", { code: error.code ?? "unknown", status: error.status ?? 0 });
      return "unavailable";
    },
    onSignInRefused(owner, kind) {
      const { userId } = owner;
      if (!userId) return;
      after(() =>
        recordSignInRefusal(userId, kind, {
          async limiter(key, max, windowSeconds) {
            const { data, error } = await createAdminClient().rpc("check_rate_limit", { p_key: key, p_max: max, p_window_seconds: windowSeconds });
            return !error && data === true;
          },
          record: (id, event) => recordSecurityEvent({ userId: id, kind: event }),
        }),
      );
    },
    async openRecovery(owner, secret) {
      const pepper = getRecoveryPepper();
      if (!pepper || !owner.userId) return false;
      const record = await loadRecovery(pepper, owner.userId).catch((error: unknown) => {
        log.error("recovery settings unavailable", { error });
        return null;
      });
      if (!record) return false;
      const kdf = LOGIN_VERIFIER_RE.test(secret) ? await getLoginKdf(owner.userId) : null;
      if (LOGIN_VERIFIER_RE.test(secret) && !kdf) return false;
      const now = Date.now();
      const opened = await matchesGate({ secret, birthdate: record.settings.birthdate, timeZone: getRecoveryTimeZone(), kdf, now });
      if (!opened) return false;
      (await cookies()).set(RECOVERY_TICKET_COOKIE, issueTicket(pepper, now), {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        path: "/login",
        maxAge: TICKET_TTL_MS / 1000,
      });
      await recordSecurityEvent({ userId: owner.userId, kind: "remote_recovery_opened" });
      return true;
    },
  };
}

function finish(result: OwnerLoginResult): AuthFormState {
  if (result.type === "state") return result.state;
  if (result.type === "recover") redirect("/login/continue");
  redirect(result.type === "signed-in" ? sanitizeNext(result.next, "/") : LOGIN_PATHS.passwordChanged);
}

export async function getLoginParams(): Promise<LoginParams> {
  try {
    const owner = await getVaultOwner();
    if (!owner.passwordSetAt || !owner.userId) return { mode: "initial" };
    const kdf = await getLoginKdf(owner.userId);
    return kdf ? { mode: "derived", kdf } : { mode: "legacy" };
  } catch (error) {
    log.error("sign-in settings unavailable", { error });
    return { mode: "error", message: error instanceof VaultSetupError ? AUTH_MESSAGES.misconfigured : AUTH_MESSAGES.unavailable };
  }
}

export async function signIn(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  return finish(await runSignIn(deps(), formData));
}

export async function setUpPassword(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  return finish(await runSetup(deps(), formData));
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  const { live } = await getLiveUser(supabase).catch(() => ({ live: null }));
  if (live) await recordSecurityEvent({ userId: live.user.id, kind: "signed_out", sessionId: live.sessionId });
  await clearLocalSession(supabase);
  redirect("/login?signedOut=1");
}
