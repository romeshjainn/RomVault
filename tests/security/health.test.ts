import { describe, expect, it, vi } from "vitest";
import pkg from "@/package.json";

vi.mock("next/server", () => ({ connection: vi.fn(async () => undefined) }));

describe("GET /api/health", () => {
  it("returns ok + version with no-store and nothing else", async () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "service-secret");
    vi.stubEnv("CRON_SECRET", "cron-secret");
    const { GET } = await import("@/app/api/health/route");
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const text = await res.text();
    expect(text).not.toContain("secret");
    const body = JSON.parse(text);
    expect(Object.keys(body).sort()).toEqual(["ok", "version"]);
    expect(body.ok).toBe(true);
    expect(body.version.startsWith(pkg.version)).toBe(true);
    vi.unstubAllEnvs();
  });

  it("reports Supabase separately, bounded and reused between callers", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("down");
    });
    vi.stubGlobal("fetch", fetchMock);
    const { GET } = await import("@/app/api/health/route");
    const request = new Request("https://vault.test/api/health?deep=1");
    const [first, second] = await Promise.all([GET(request), GET(request)]);
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ ok: true, supabase: "down" });
    expect(await second.json()).toMatchObject({ supabase: "down" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("appends a short commit only when it looks like a git sha", async () => {
    const { appVersion } = await import("@/lib/security/version");
    expect(appVersion("0123456789abcdef0123456789abcdef01234567")).toBe(`${pkg.version}+0123456`);
    expect(appVersion("not-a-sha;rm")).toBe(pkg.version);
    expect(appVersion(undefined)).toBe(pkg.version);
  });
});
