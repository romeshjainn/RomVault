import type { RateLimiter, RateLimitWindow } from "./auth-guard";
import type { SignInRefusal } from "./owner-login";

export const REFUSAL_EVENT_LIMIT: RateLimitWindow = { max: 1, windowSeconds: 6 * 3_600 };

export async function recordSignInRefusal(
  userId: string,
  kind: SignInRefusal,
  deps: { limiter: RateLimiter; record: (userId: string, kind: SignInRefusal) => Promise<unknown> },
): Promise<void> {
  try {
    if (await deps.limiter(`auth:event:${kind}:${userId}`, REFUSAL_EVENT_LIMIT.max, REFUSAL_EVENT_LIMIT.windowSeconds)) {
      await deps.record(userId, kind);
    }
  } catch {}
}
