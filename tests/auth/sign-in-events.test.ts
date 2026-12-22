import { describe, expect, it, vi } from "vitest";
import { runSignIn, type OwnerLoginDeps, type SignInOutcome } from "@/app/(auth)/_lib/owner-login";
import { recordSignInRefusal, REFUSAL_EVENT_LIMIT } from "@/app/(auth)/_lib/sign-in-events";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { describeSecurityEvent } from "@/lib/auth/sessions";

const form = () => {
  const data = new FormData();
  data.set("password", "nope");
  return data;
};

function deps(outcome: SignInOutcome, overrides: Partial<OwnerLoginDeps> = {}): OwnerLoginDeps {
  return {
    owner: async () => ({ loginEmail: "owner@vault.invalid", userId: "user", passwordSetAt: "2026-11-30T00:00:00Z" }),
    rateLimit: async () => "ok",
    initialPassword: () => null,
    signIn: async () => outcome,
    setPassword: async () => "ok",
    onSignInRefused: vi.fn(),
    ...overrides,
  };
}

const message = (text: string) => ({ type: "state", state: { status: "error", message: text } });

describe("refused sign-ins", () => {
  it("reports wrong passwords and lockouts without changing the answer", async () => {
    const wrong = deps("wrong");
    expect(await runSignIn(wrong, form())).toEqual(message(AUTH_MESSAGES.wrongPassword));
    expect(wrong.onSignInRefused).toHaveBeenCalledWith(expect.objectContaining({ userId: "user" }), "sign_in_failed");
    const limited = deps("ok", { rateLimit: async () => "limited" });
    expect(await runSignIn(limited, form())).toEqual(message(AUTH_MESSAGES.rateLimited));
    expect(limited.onSignInRefused).toHaveBeenCalledWith(expect.anything(), "sign_in_locked");
  });

  it("stays quiet for good sign-ins, outages and the recovery doorway", async () => {
    for (const value of [deps("ok"), deps("unavailable"), deps("wrong", { openRecovery: async () => true })]) {
      await runSignIn(value, form());
      expect(value.onSignInRefused).not.toHaveBeenCalled();
    }
  });

  it("gives the same answer when reporting throws", async () => {
    const broken = deps("wrong", {
      onSignInRefused: () => {
        throw new Error("down");
      },
    });
    expect(await runSignIn(broken, form())).toEqual(message(AUTH_MESSAGES.wrongPassword));
  });

  it("records once per window and swallows a refused insert", async () => {
    const used = new Set<string>();
    const limiter = vi.fn(async (key: string) => !used.has(key) && Boolean(used.add(key)));
    const record = vi.fn(async () => true);
    for (let i = 0; i < 20; i++) await recordSignInRefusal("user", "sign_in_failed", { limiter, record });
    await recordSignInRefusal("user", "sign_in_locked", { limiter, record });
    expect(record.mock.calls).toEqual([["user", "sign_in_failed"], ["user", "sign_in_locked"]]);
    expect(limiter).toHaveBeenCalledWith("auth:event:sign_in_failed:user", REFUSAL_EVENT_LIMIT.max, REFUSAL_EVENT_LIMIT.windowSeconds);
    const refused = async () => Promise.reject(new Error("security_events_kind_check"));
    await expect(recordSignInRefusal("other", "sign_in_failed", { limiter, record: refused })).resolves.toBeUndefined();
    await expect(recordSignInRefusal("other", "sign_in_failed", { limiter: refused, record })).resolves.toBeUndefined();
  });

  it("shows both with a warning tone", () => {
    expect(describeSecurityEvent("sign_in_failed").tone).toBe("warning");
    expect(describeSecurityEvent("sign_in_locked").tone).toBe("warning");
  });
});
