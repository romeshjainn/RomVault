import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { argon2id } from "hash-wasm";
import type { KdfParams } from "@/lib/crypto/types";

export const TICKET_TTL_MS = 10 * 60_000;
export const MAX_FAILURES = 3;
export const LOCK_MS = 24 * 60 * 60_000;
export const MAX_LOCK_MS = 7 * 24 * 60 * 60_000;
export const DEFAULT_TIME_ZONE = "Asia/Kolkata";

const LOGIN_VERIFIER_INFO = "vault-login-v1";
const LOGIN_VERIFIER_PREFIX = "Vk1";

function hmac(pepper: string, label: string, value: string): Buffer {
  return createHmac("sha256", pepper).update(`${label}\u0000${value}`).digest();
}

export function macOf(pepper: string, label: string, value: string): string {
  return hmac(pepper, label, value).toString("base64url");
}

export function macMatches(pepper: string, label: string, value: string, expected: string | null | undefined): boolean {
  if (!expected) return false;
  const actual = hmac(pepper, label, value);
  const stored = Buffer.from(expected, "base64url");
  return stored.length === actual.length && timingSafeEqual(stored, actual);
}

export function answersShare(pepper: string, salt: string): string {
  return macOf(pepper, "answers-share", salt);
}

function sealKey(pepper: string): Buffer {
  return hmac(pepper, "seal", "v1");
}

export function seal(pepper: string, value: unknown): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", sealKey(pepper), iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return [iv, ct, cipher.getAuthTag()].map((part) => part.toString("base64url")).join(".");
}

export function unseal(pepper: string, sealed: string): unknown {
  const [iv, ct, tag] = sealed.split(".").map((part) => Buffer.from(part, "base64url"));
  if (!iv || !ct || !tag) throw new Error("sealed value is malformed");
  const decipher = createDecipheriv("aes-256-gcm", sealKey(pepper), iv);
  decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8"));
}

export function issueTicket(pepper: string, now: number): string {
  const body = `${now + TICKET_TTL_MS}.${randomBytes(16).toString("base64url")}`;
  return `${body}.${macOf(pepper, "ticket", body)}`;
}

export function ticketValid(pepper: string, ticket: string | null | undefined, now: number): boolean {
  if (!ticket) return false;
  const parts = ticket.split(".");
  if (parts.length !== 3) return false;
  const [expires, nonce, mac] = parts;
  const expiresAt = Number(expires);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now || expiresAt > now + TICKET_TTL_MS) return false;
  return macMatches(pepper, "ticket", `${expires}.${nonce}`, mac);
}

export function isBirthdate(value: string): boolean {
  const match = /^(\d{2})(\d{2})(\d{4})$/.exec(value);
  if (!match) return false;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return year >= 1900 && date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function gateCandidates(birthdate: string, timeZone: string, now: number): string[] {
  const format = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const codes = [-1, 0, 1].map((offset) => `${birthdate}${format.format(new Date(now + offset * 60_000)).replace(":", "")}`);
  return [...new Set(codes)];
}

export async function loginVerifierFor(candidate: string, kdf: KdfParams): Promise<string> {
  const raw = await argon2id({
    password: new TextEncoder().encode(candidate.normalize("NFKC")),
    salt: Buffer.from(kdf.salt, "base64url"),
    parallelism: kdf.parallelism,
    iterations: kdf.iterations,
    memorySize: kdf.memoryKiB,
    hashLength: 32,
    outputType: "binary",
  });
  const bits = Buffer.from(hkdfSync("sha256", raw, Buffer.alloc(0), LOGIN_VERIFIER_INFO, 32));
  raw.fill(0);
  return `${LOGIN_VERIFIER_PREFIX}${bits.toString("base64url")}`;
}

function sameString(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

const GATE_CACHE_SIZE = 8;
const gateVerifiers = new Map<string, Promise<string>>();

export function gateVerifierFor(candidate: string, kdf: KdfParams): Promise<string> {
  const key = JSON.stringify([candidate, kdf.salt, kdf.memoryKiB, kdf.iterations, kdf.parallelism]);
  const saved = gateVerifiers.get(key);
  if (saved) return saved;
  const next = loginVerifierFor(candidate, kdf);
  gateVerifiers.set(key, next);
  next.catch(() => gateVerifiers.delete(key));
  for (const oldest of gateVerifiers.keys()) {
    if (gateVerifiers.size <= GATE_CACHE_SIZE) break;
    gateVerifiers.delete(oldest);
  }
  return next;
}

export async function matchesGate(input: {
  secret: string;
  birthdate: string;
  timeZone: string;
  kdf: KdfParams | null;
  now: number;
}): Promise<boolean> {
  let matched = false;
  for (const candidate of gateCandidates(input.birthdate, input.timeZone, input.now)) {
    const expected = input.kdf ? await gateVerifierFor(candidate, input.kdf) : candidate;
    if (sameString(expected, input.secret)) matched = true;
  }
  return matched;
}

export type LockState = { failures: number; lockouts: number; lockedUntil: string | null };

export function lockStatus(state: LockState, now: number): "open" | "locked" {
  if (state.lockedUntil && Date.parse(state.lockedUntil) > now) return "locked";
  return "open";
}

export function afterFailure(state: LockState, now: number): LockState {
  const failures = state.failures + 1;
  if (failures < MAX_FAILURES) return { ...state, failures };
  const lockouts = state.lockouts + 1;
  const duration = Math.min(LOCK_MS * 2 ** Math.min(lockouts - 1, 8), MAX_LOCK_MS);
  return { failures: 0, lockouts, lockedUntil: new Date(now + duration).toISOString() };
}
