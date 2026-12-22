import { describe, expect, it } from "vitest";
import { deriveLoginVerifier } from "@/lib/auth/login-verifier";
import {
  afterFailure,
  gateCandidates,
  gateVerifierFor,
  isBirthdate,
  issueTicket,
  lockStatus,
  LOCK_MS,
  MAX_LOCK_MS,
  loginVerifierFor,
  macMatches,
  macOf,
  matchesGate,
  seal,
  ticketValid,
  TICKET_TTL_MS,
  unseal,
} from "@/lib/recovery/gate";
import { minimumKdfParams } from "../crypto/fixtures";

const PEPPER = "p".repeat(40);
const NOW = Date.UTC(2026, 11, 11, 9, 5, 20);

describe("birthdate", () => {
  it("accepts real DDMMYYYY dates only", () => {
    expect(isBirthdate("15031998")).toBe(true);
    expect(isBirthdate("29022000")).toBe(true);
    expect(isBirthdate("29022001")).toBe(false);
    expect(isBirthdate("31041998")).toBe(false);
    expect(isBirthdate("1503199")).toBe(false);
    expect(isBirthdate("15-03-1998")).toBe(false);
  });
});

describe("doorway", () => {
  it("builds codes for the previous, current and next minute in the given time zone", () => {
    expect(gateCandidates("15031998", "Asia/Kolkata", NOW)).toEqual(["150319981434", "150319981435", "150319981436"]);
    expect(gateCandidates("15031998", "UTC", NOW)).toEqual(["150319980904", "150319980905", "150319980906"]);
  });

  it("derives the same login verifier as the browser", async () => {
    const kdf = minimumKdfParams();
    expect(await loginVerifierFor("150319981435", kdf)).toBe(await deriveLoginVerifier("150319981435", kdf));
  });

  it("matches the derived code within a minute and nothing else", async () => {
    const kdf = minimumKdfParams();
    const at = (code: string) => deriveLoginVerifier(code, kdf);
    const base = { birthdate: "15031998", timeZone: "Asia/Kolkata", kdf, now: NOW };
    expect(await matchesGate({ ...base, secret: await at("150319981435") })).toBe(true);
    expect(await matchesGate({ ...base, secret: await at("150319981436") })).toBe(true);
    expect(await matchesGate({ ...base, secret: await at("150319981440") })).toBe(false);
    expect(await matchesGate({ ...base, secret: await at("150319991435") })).toBe(false);
  });

  it("derives each code once per set of KDF parameters", async () => {
    const kdf = minimumKdfParams();
    const first = gateVerifierFor("150319981435", kdf);
    expect(gateVerifierFor("150319981435", { ...kdf })).toBe(first);
    const other = gateVerifierFor("150319981435", { ...kdf, salt: "BBBBBBBBBBBBBBBBBBBBBB" });
    expect(await other).not.toBe(await first);
  });

  it("compares raw codes for accounts without a derived login", async () => {
    const base = { birthdate: "15031998", timeZone: "Asia/Kolkata", kdf: null, now: NOW };
    expect(await matchesGate({ ...base, secret: "150319981435" })).toBe(true);
    expect(await matchesGate({ ...base, secret: "15031998" })).toBe(false);
  });
});

describe("ticket", () => {
  it("is valid only until it expires and only with the same secret", () => {
    const ticket = issueTicket(PEPPER, NOW);
    expect(ticketValid(PEPPER, ticket, NOW + 1000)).toBe(true);
    expect(ticketValid(PEPPER, ticket, NOW + TICKET_TTL_MS)).toBe(false);
    expect(ticketValid("q".repeat(40), ticket, NOW + 1000)).toBe(false);
    expect(ticketValid(PEPPER, ticket.replace(/^\d/, "9"), NOW + 1000)).toBe(false);
    expect(ticketValid(PEPPER, undefined, NOW)).toBe(false);
  });
});

describe("sealing and MACs", () => {
  it("round-trips sealed settings and refuses another secret", () => {
    const sealed = seal(PEPPER, { birthdate: "15031998", prompts: ["a"] });
    expect(sealed).not.toContain("15031998");
    expect(unseal(PEPPER, sealed)).toEqual({ birthdate: "15031998", prompts: ["a"] });
    expect(() => unseal("q".repeat(40), sealed)).toThrow();
  });

  it("checks MACs per label", () => {
    const mac = macOf(PEPPER, "answers", "value");
    expect(macMatches(PEPPER, "answers", "value", mac)).toBe(true);
    expect(macMatches(PEPPER, "proof", "value", mac)).toBe(false);
    expect(macMatches(PEPPER, "answers", "other", mac)).toBe(false);
    expect(macMatches(PEPPER, "answers", "value", null)).toBe(false);
  });
});

describe("lockout", () => {
  it("locks for a day after three wrong answers, longer after each lockout, at most a week", () => {
    let state = { failures: 0, lockouts: 0, lockedUntil: null as string | null };
    state = afterFailure(state, NOW);
    state = afterFailure(state, NOW);
    expect(lockStatus(state, NOW)).toBe("open");
    state = afterFailure(state, NOW);
    expect(state).toEqual({ failures: 0, lockouts: 1, lockedUntil: new Date(NOW + LOCK_MS).toISOString() });
    expect(lockStatus(state, NOW)).toBe("locked");
    expect(lockStatus(state, NOW + LOCK_MS + 1)).toBe("open");
    const second = afterFailure(afterFailure(afterFailure(state, NOW), NOW), NOW);
    expect(second.lockedUntil).toBe(new Date(NOW + 2 * LOCK_MS).toISOString());
    expect(afterFailure({ failures: 2, lockouts: 9, lockedUntil: null }, NOW).lockedUntil).toBe(new Date(NOW + MAX_LOCK_MS).toISOString());
  });
});
