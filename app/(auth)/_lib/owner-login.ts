import type { AuthFormState } from "@/lib/auth/form-state";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { fieldErrorsOf, formDataToObject, loginSchema, setupPasswordSchema } from "@/lib/auth/schemas";
import { VaultSetupError } from "@/lib/auth/setup-error";
import type { VaultOwner } from "@/lib/auth/owner";
import type { KdfParams } from "@/lib/crypto/types";
import { matchesInitialPassword, type AuthRateLimitOutcome } from "./auth-guard";

export type SignInOutcome = "ok" | "wrong" | "rate_limited" | "misconfigured" | "unavailable";

export type SignInRefusal = "sign_in_failed" | "sign_in_locked";

export type SetPasswordOutcome = "ok" | "already_set" | "weak" | "unavailable";

export type OwnerLoginDeps = {
  owner(): Promise<VaultOwner>;
  rateLimit(owner: VaultOwner): Promise<AuthRateLimitOutcome>;
  initialPassword(): string | null;
  signIn(owner: VaultOwner, password: string): Promise<SignInOutcome>;
  setPassword(owner: VaultOwner, password: string, kdf: KdfParams): Promise<SetPasswordOutcome>;
  openRecovery?(owner: VaultOwner, secret: string): Promise<boolean>;
  onSignInRefused?(owner: VaultOwner, kind: SignInRefusal): void;
};

export type OwnerLoginResult =
  | { type: "state"; state: AuthFormState }
  | { type: "signed-in"; next: string | undefined }
  | { type: "sign-in-again" }
  | { type: "recover" };

function failed(message: string): OwnerLoginResult {
  return { type: "state", state: { status: "error", message } };
}

function invalid(fieldErrors: Record<string, string>): OwnerLoginResult {
  return { type: "state", state: { status: "error", fieldErrors } };
}

function reportRefusal(deps: OwnerLoginDeps, owner: VaultOwner, kind: SignInRefusal) {
  try {
    deps.onSignInRefused?.(owner, kind);
  } catch {}
}

async function admit(deps: OwnerLoginDeps): Promise<{ owner: VaultOwner } | { denied: OwnerLoginResult }> {
  let owner: VaultOwner;
  try {
    owner = await deps.owner();
  } catch (error) {
    return { denied: failed(error instanceof VaultSetupError ? AUTH_MESSAGES.misconfigured : AUTH_MESSAGES.unavailable) };
  }
  const limit = await deps.rateLimit(owner);
  if (limit === "limited") reportRefusal(deps, owner, "sign_in_locked");
  if (limit === "limited") return { denied: failed(AUTH_MESSAGES.rateLimited) };
  if (limit === "unavailable") return { denied: failed(AUTH_MESSAGES.unavailable) };
  return { owner };
}

function checkInitialPassword(deps: OwnerLoginDeps, candidate: string): OwnerLoginResult | null {
  const initial = deps.initialPassword();
  if (initial === null) return failed(AUTH_MESSAGES.notConfigured);
  return matchesInitialPassword(candidate, initial) ? null : failed(AUTH_MESSAGES.wrongPassword);
}

async function openRecovery(deps: OwnerLoginDeps, owner: VaultOwner, secret: string): Promise<boolean> {
  try {
    return (await deps.openRecovery?.(owner, secret)) === true;
  } catch {
    return false;
  }
}

export async function runSignIn(deps: OwnerLoginDeps, formData: FormData): Promise<OwnerLoginResult> {
  const parsed = loginSchema.safeParse(formDataToObject(formData, ["password", "next"]));
  if (!parsed.success) return invalid(fieldErrorsOf(parsed.error));

  const admitted = await admit(deps);
  if ("denied" in admitted) return admitted.denied;
  const { owner } = admitted;

  if (!owner.passwordSetAt) {
    return checkInitialPassword(deps, parsed.data.password) ?? { type: "state", state: { status: "setup" } };
  }

  switch (await deps.signIn(owner, parsed.data.password)) {
    case "ok":
      return { type: "signed-in", next: parsed.data.next };
    case "wrong":
      if (await openRecovery(deps, owner, parsed.data.password)) return { type: "recover" };
      reportRefusal(deps, owner, "sign_in_failed");
      return failed(AUTH_MESSAGES.wrongPassword);
    case "rate_limited":
      reportRefusal(deps, owner, "sign_in_locked");
      return failed(AUTH_MESSAGES.rateLimited);
    case "misconfigured":
      return failed(AUTH_MESSAGES.misconfigured);
    case "unavailable":
      return failed(AUTH_MESSAGES.unavailable);
  }
}

export async function runSetup(deps: OwnerLoginDeps, formData: FormData): Promise<OwnerLoginResult> {
  const parsed = setupPasswordSchema.safeParse(formDataToObject(formData, ["initialPassword", "password", "loginKdf", "next"]));
  if (!parsed.success) return invalid(fieldErrorsOf(parsed.error));

  const admitted = await admit(deps);
  if ("denied" in admitted) return admitted.denied;
  if (admitted.owner.passwordSetAt) return failed(AUTH_MESSAGES.alreadySet);
  const denied = checkInitialPassword(deps, parsed.data.initialPassword);
  if (denied) return denied;

  switch (await deps.setPassword(admitted.owner, parsed.data.password, parsed.data.loginKdf)) {
    case "already_set":
      return failed(AUTH_MESSAGES.alreadySet);
    case "weak":
      return invalid({ password: AUTH_MESSAGES.weakPassword });
    case "unavailable":
      return failed(AUTH_MESSAGES.unavailable);
  }

  try {
    const signedIn = await deps.signIn(await deps.owner(), parsed.data.password);
    return signedIn === "ok" ? { type: "signed-in", next: parsed.data.next } : { type: "sign-in-again" };
  } catch {
    return { type: "sign-in-again" };
  }
}
