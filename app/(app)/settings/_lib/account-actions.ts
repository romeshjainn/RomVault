import type { KdfParams } from "@/lib/crypto/types";
import { fieldErrorsOf, formDataToObject } from "@/lib/auth/schemas";
import { AccountAdminError, deleteAccountCompletely, type AccountAdmin } from "./account-admin";
import {
  ACCOUNT_MESSAGES,
  changeAccountPasswordSchema,
  deleteAccountSchema,
  eraseVaultSchema,
  resetAccountPasswordSchema,
  type SettingsActionState,
} from "./account-schemas";

export type SessionUser = { id: string; email: string; sessionId?: string | null };

export type AccountEventKind = "account_password_changed";

export type PasswordCheck = "ok" | "wrong" | "rate_limited" | "unavailable";

export type AccountDeps = {
  currentUser(): Promise<SessionUser | null>;
  verifyPassword(email: string, password: string): Promise<PasswordCheck>;
  admin(): AccountAdmin;
  updatePassword(userId: string, password: string, kdf: KdfParams): Promise<"ok" | "weak" | "unavailable">;
  signInAgain(email: string, password: string): Promise<boolean>;
  recordEvent(kind: AccountEventKind, user: SessionUser): Promise<void>;
  signOutLocal(): Promise<void>;
};

export type ProofCheck = "ok" | "wrong" | "unavailable";

export const REAUTH_LIMIT = { max: 5, windowSeconds: 900 } as const;
export const PROOF_LIMIT = { max: 5, windowSeconds: 3_600 } as const;

function error(message: string, fieldErrors?: Record<string, string>): SettingsActionState {
  return fieldErrors ? { status: "error", message, fieldErrors } : { status: "error", message };
}

async function reauthenticate(deps: AccountDeps, user: SessionUser, password: string): Promise<SettingsActionState | null> {
  let allowed: boolean;
  try {
    allowed = await deps.admin().rateLimit(`account-reauth:${user.id}`, REAUTH_LIMIT.max, REAUTH_LIMIT.windowSeconds);
  } catch {
    return error(ACCOUNT_MESSAGES.unavailable);
  }
  if (!allowed) return error(ACCOUNT_MESSAGES.rateLimited);
  const check = await deps.verifyPassword(user.email, password);
  if (check === "wrong") return error(ACCOUNT_MESSAGES.wrongPassword, { password: ACCOUNT_MESSAGES.wrongPassword, currentPassword: ACCOUNT_MESSAGES.wrongPassword });
  if (check === "rate_limited") return error(ACCOUNT_MESSAGES.rateLimited);
  if (check === "unavailable") return error(ACCOUNT_MESSAGES.unavailable);
  return null;
}

function onlyField(state: SettingsActionState, field: string): SettingsActionState {
  if (!state.fieldErrors) return state;
  const value = state.fieldErrors[field];
  return value ? { ...state, fieldErrors: { [field]: value } } : { status: state.status, message: state.message };
}

export async function runChangeAccountPassword(deps: AccountDeps, formData: FormData): Promise<SettingsActionState> {
  const parsed = changeAccountPasswordSchema.safeParse(formDataToObject(formData, ["currentPassword", "password", "loginKdf"]));
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsOf(parsed.error) };

  let user: SessionUser | null;
  try {
    user = await deps.currentUser();
  } catch {
    return error(ACCOUNT_MESSAGES.unavailable);
  }
  if (!user) return error(ACCOUNT_MESSAGES.signedOut);

  const denied = await reauthenticate(deps, user, parsed.data.currentPassword);
  if (denied) return onlyField(denied, "currentPassword");

  return applyPassword(deps, user, parsed.data.password, parsed.data.loginKdf);
}

export async function runResetAccountPassword(
  deps: AccountDeps & { verifyProof(userId: string, proof: string): Promise<ProofCheck> },
  formData: FormData,
): Promise<SettingsActionState> {
  const parsed = resetAccountPasswordSchema.safeParse(formDataToObject(formData, ["proof", "password", "loginKdf"]));
  if (!parsed.success) return error(ACCOUNT_MESSAGES.wrongProof);

  let user: SessionUser | null;
  let allowed: boolean;
  try {
    user = await deps.currentUser();
    if (!user) return error(ACCOUNT_MESSAGES.signedOut);
    allowed = await deps.admin().rateLimit(`account-proof:${user.id}`, PROOF_LIMIT.max, PROOF_LIMIT.windowSeconds);
  } catch {
    return error(ACCOUNT_MESSAGES.unavailable);
  }
  if (!allowed) return error(ACCOUNT_MESSAGES.rateLimited);

  const check = await deps.verifyProof(user.id, parsed.data.proof).catch(() => "unavailable" as const);
  if (check === "wrong") return error(ACCOUNT_MESSAGES.wrongProof);
  if (check !== "ok") return error(ACCOUNT_MESSAGES.unavailable);

  return applyPassword(deps, user, parsed.data.password, parsed.data.loginKdf);
}

async function applyPassword(deps: AccountDeps, user: SessionUser, password: string, kdf: KdfParams): Promise<SettingsActionState> {
  const updated = await deps.updatePassword(user.id, password, kdf);
  if (updated === "weak") {
    const message = "Choose a stronger password with a mix of letters, numbers and symbols.";
    return error(message, { password: message });
  }
  if (updated === "unavailable") return error(ACCOUNT_MESSAGES.unavailable);

  await deps.recordEvent("account_password_changed", user).catch(() => undefined);
  if (await deps.signInAgain(user.email, password).catch(() => false)) {
    return { status: "success", message: ACCOUNT_MESSAGES.passwordUpdated };
  }
  await deps.signOutLocal().catch(() => undefined);
  return { status: "success", message: ACCOUNT_MESSAGES.passwordUpdated, signedOut: true };
}

export async function runVerifyErase(deps: AccountDeps, formData: FormData): Promise<SettingsActionState> {
  const parsed = eraseVaultSchema.safeParse(formDataToObject(formData, ["password", "confirmation"]));
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsOf(parsed.error) };

  let user: SessionUser | null;
  try {
    user = await deps.currentUser();
  } catch {
    return error(ACCOUNT_MESSAGES.unavailable);
  }
  if (!user) return error(ACCOUNT_MESSAGES.signedOut);

  const denied = await reauthenticate(deps, user, parsed.data.password);
  if (denied) return onlyField(denied, "password");

  return { status: "success" };
}

export async function runDeleteAccount(deps: AccountDeps, formData: FormData): Promise<SettingsActionState> {
  const parsed = deleteAccountSchema.safeParse(formDataToObject(formData, ["password", "confirmation"]));
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsOf(parsed.error) };

  let user: SessionUser | null;
  try {
    user = await deps.currentUser();
  } catch {
    return error(ACCOUNT_MESSAGES.unavailable);
  }
  if (!user) return error(ACCOUNT_MESSAGES.signedOut);

  const denied = await reauthenticate(deps, user, parsed.data.password);
  if (denied) return onlyField(denied, "password");

  try {
    await deleteAccountCompletely(deps.admin(), user.id);
  } catch (cause) {
    const storage = cause instanceof AccountAdminError && cause.code === "storage";
    return error(storage ? ACCOUNT_MESSAGES.storageCleanupFailed : ACCOUNT_MESSAGES.deleteFailed);
  }

  await deps.signOutLocal().catch(() => undefined);
  return { status: "success" };
}
