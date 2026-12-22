import { connection } from "next/server";
import { appVersion } from "@/lib/security/version";
import { getPublicEnv } from "@/lib/supabase/env";

const PROBE_TIMEOUT_MS = 2_000;
const PROBE_REUSE_MS = 10_000;

let probe: { at: number; result: Promise<"up" | "down"> } | null = null;

async function runProbe(): Promise<"up" | "down"> {
  try {
    const { supabaseUrl, supabaseAnonKey } = getPublicEnv();
    const response = await fetch(`${supabaseUrl}/auth/v1/health`, {
      headers: { apikey: supabaseAnonKey },
      cache: "no-store",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    return response.ok ? "up" : "down";
  } catch {
    return "down";
  }
}

function supabaseStatus() {
  const now = Date.now();
  if (!probe || now - probe.at >= PROBE_REUSE_MS) probe = { at: now, result: runProbe() };
  return probe.result;
}

export async function GET(request?: Request) {
  await connection();
  const deep = request ? new URL(request.url).searchParams.get("deep") === "1" : false;
  return Response.json(
    { ok: true, version: appVersion(), ...(deep ? { supabase: await supabaseStatus() } : {}) },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
