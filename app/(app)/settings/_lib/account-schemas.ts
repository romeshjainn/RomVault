import { z } from "zod";
import { currentPassword, loginKdf, loginVerifier } from "@/lib/auth/schemas";
import { PROOF_RE } from "@/lib/recovery/remote-crypto";

export const DELETE_CONFIRMATION = "DELETE";

export const changeAccountPasswordSchema = z
  .object({
    currentPassword,
    password: loginVerifier,
    loginKdf,
  })
  .refine((data) => data.password !== data.currentPassword, {
    error: "Choose a password that's different from your current one.",
    path: ["password"],
  });

export const resetAccountPasswordSchema = z.object({ proof: z.string().regex(PROOF_RE), password: loginVerifier, loginKdf });

export const deleteAccountSchema = z.object({
  password: currentPassword,
  confirmation: z
    .string({ error: `Type ${DELETE_CONFIRMATION} to confirm.` })
    .trim()
    .refine((value) => value === DELETE_CONFIRMATION, { error: `Type ${DELETE_CONFIRMATION} to confirm.` }),
});

export const ERASE_CONFIRMATION = "ERASE";

export const eraseVaultSchema = z.object({
  password: currentPassword,
  confirmation: z
    .string({ error: `Type ${ERASE_CONFIRMATION} to confirm.` })
    .trim()
    .refine((value) => value === ERASE_CONFIRMATION, { error: `Type ${ERASE_CONFIRMATION} to confirm.` }),
});

export type SettingsActionState = {
  status: "idle" | "error" | "success";
  message?: string;
  signedOut?: boolean;
  fieldErrors?: Record<string, string>;
};

export const initialSettingsActionState: SettingsActionState = { status: "idle" };

export const ACCOUNT_MESSAGES = {
  wrongProof: "Vault couldn't confirm this reset. Your sign-in password hasn't changed.",
  wrongPassword: "That password is incorrect.",
  rateLimited: "Too many attempts. Wait a few minutes and try again.",
  signedOut: "Your session has ended. Sign in again to continue.",
  unavailable: "Vault couldn't reach the server. Try again in a moment.",
  passwordUpdated: "Password changed. Every other session was signed out.",
  storageCleanupFailed: "Your files couldn't be removed, so your account was kept. Try again in a moment.",
  deleteFailed: "Your account couldn't be deleted. Try again in a moment.",
} as const;
