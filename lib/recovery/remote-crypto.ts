import { hashArgon2id } from "@/lib/crypto/argon2";
import { keyringAad } from "@/lib/crypto/aad";
import { fromBase64Url, toBase64Url, utf8Encode } from "@/lib/crypto/encoding";
import { assertKdfParams, deriveMasterKey } from "@/lib/crypto/kdf";
import { deriveRecoveryWrappingKey, parseRecoveryKey, unwrapKey, wrapKey } from "@/lib/crypto/keys";
import type { Envelope, KdfParams } from "@/lib/crypto/types";

const VERIFY_INFO = "vault-answers-verify-v1";
const WRAP_INFO = "vault-answers-wrap-v1";
const PROOF_INFO = "vault-recovery-proof-v1";
const SEPARATOR = "\u001f";

export const ANSWER_COUNT = 3;
export const PROOF_RE = /^[A-Za-z0-9_-]{43}$/;

export function normalizeAnswer(answer: string): string {
  return answer.normalize("NFKC").toLowerCase().replace(/[\s\-_.,'"/\\]+/g, "");
}

async function hkdfBits(ikm: Uint8Array, info: string, salt: Uint8Array = new Uint8Array(0)): Promise<Uint8Array<ArrayBuffer>> {
  const base = await crypto.subtle.importKey("raw", new Uint8Array(ikm), "HKDF", false, ["deriveBits"]);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(salt), info: utf8Encode(info) }, base, 256),
  );
}

export async function deriveAnswerSecret(answers: readonly string[], kdf: KdfParams): Promise<Uint8Array> {
  assertKdfParams(kdf);
  const normalized = answers.map(normalizeAnswer);
  if (normalized.length !== ANSWER_COUNT || normalized.some((answer) => answer.length === 0)) {
    throw new Error("All answers are required.");
  }
  const password = utf8Encode(normalized.join(SEPARATOR));
  try {
    return await hashArgon2id({
      password,
      salt: fromBase64Url(kdf.salt),
      parallelism: kdf.parallelism,
      iterations: kdf.iterations,
      memoryKiB: kdf.memoryKiB,
      hashLength: 32,
    });
  } finally {
    password.fill(0);
  }
}

export async function answerVerifier(secret: Uint8Array): Promise<string> {
  return toBase64Url(await hkdfBits(secret, VERIFY_INFO));
}

async function answerWrappingKey(secret: Uint8Array, serverShare: string): Promise<CryptoKey> {
  const bits = await hkdfBits(secret, WRAP_INFO, fromBase64Url(serverShare));
  try {
    return await crypto.subtle.importKey("raw", bits, { name: "AES-GCM" }, false, ["wrapKey", "unwrapKey"]);
  } finally {
    bits.fill(0);
  }
}

export async function wrapUnderAnswers(vaultKey: CryptoKey, secret: Uint8Array, serverShare: string, userId: string): Promise<Envelope> {
  return wrapKey(vaultKey, await answerWrappingKey(secret, serverShare), keyringAad(userId, "answers"));
}

export async function unwrapWithAnswers(wrapped: Envelope, secret: Uint8Array, serverShare: string, userId: string): Promise<CryptoKey> {
  return unwrapKey(wrapped, await answerWrappingKey(secret, serverShare), keyringAad(userId, "answers"), { extractable: true });
}

export async function unwrapWithRecoveryKey(wrapped: Envelope, recoveryKey: string, userId: string): Promise<CryptoKey> {
  const bytes = parseRecoveryKey(recoveryKey);
  try {
    return await unwrapKey(wrapped, await deriveRecoveryWrappingKey(bytes), keyringAad(userId, "recovery"), { extractable: true });
  } finally {
    bytes.fill(0);
  }
}

export async function vaultProof(vaultKey: CryptoKey): Promise<string> {
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", vaultKey));
  try {
    return toBase64Url(await hkdfBits(raw, PROOF_INFO));
  } finally {
    raw.fill(0);
  }
}

export async function rewrapUnderPassword(vaultKey: CryptoKey, password: string, kdf: KdfParams, userId: string): Promise<Envelope> {
  const masterKey = await deriveMasterKey(password, kdf);
  const wrapped = await wrapKey(vaultKey, masterKey, keyringAad(userId, "master"));
  await unwrapKey(wrapped, await deriveMasterKey(password, kdf), keyringAad(userId, "master"));
  return wrapped;
}
