export const SW_VERSION = "v1";
export const CACHE_PREFIX = "vault-";
export const SHELL_CACHE = CACHE_PREFIX + "shell-" + SW_VERSION;
export const STATIC_CACHE = CACHE_PREFIX + "static-" + SW_VERSION;
export const PAYLOAD_CACHE = CACHE_PREFIX + "shell-rsc-" + SW_VERSION;
export const SHELL_CACHE_PREFIX = CACHE_PREFIX + "shell-";
export const CURRENT_CACHES = [SHELL_CACHE, STATIC_CACHE, PAYLOAD_CACHE];
export const MAX_SHELL_ENTRIES = 40;
export const MAX_STATIC_ENTRIES = 300;
export const NAVIGATION_TIMEOUT_MS = 3000;

export type SwStrategy = "navigation" | "network" | "static" | "bypass";

export type SwHeaders = { get(name: string): string | null };

export type SwRequestLike = {
  url: string;
  method: string;
  mode: string;
  destination: string;
  headers: SwHeaders;
};

export type SwResponseLike = {
  status: number;
  type: string;
  redirected: boolean;
  headers: SwHeaders;
};

const NEVER_CACHE_PREFIXES = ["/api", "/s", "/login"];
const OFFLINE_FALLBACK_PREFIXES = ["/login"];
const NEVER_CACHE_EXACT = ["/sw.js", "/manifest.webmanifest", "/ota/manifest.json"];
const STATIC_PREFIXES = ["/_next/static/", "/icons/", "/pdfjs/"];
const STATIC_EXACT = ["/favicon.ico"];

function matchesRoute(pathname: string, route: string): boolean {
  return pathname === route || pathname.startsWith(route + "/");
}

export function isNeverCachedPath(pathname: string): boolean {
  if (NEVER_CACHE_EXACT.indexOf(pathname) !== -1) return true;
  return NEVER_CACHE_PREFIXES.some((route) => matchesRoute(pathname, route));
}

export function hasOfflineFallbackOnly(pathname: string): boolean {
  return OFFLINE_FALLBACK_PREFIXES.some((route) => matchesRoute(pathname, route));
}

export function isImmutableAssetPath(pathname: string): boolean {
  return pathname.startsWith("/_next/static/");
}

export function isStaticAssetPath(pathname: string): boolean {
  if (STATIC_EXACT.indexOf(pathname) !== -1) return true;
  return STATIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function isRscRequest(url: URL, headers: SwHeaders): boolean {
  return (
    url.searchParams.has("_rsc") ||
    headers.get("rsc") !== null ||
    headers.get("next-router-prefetch") !== null ||
    headers.get("next-action") !== null
  );
}

export function isPageTransition(request: SwRequestLike, origin: string): boolean {
  if (request.method !== "GET" || request.headers.get("rsc") !== "1") return false;
  if (request.headers.get("next-router-prefetch") !== null || request.headers.get("next-router-segment-prefetch") !== null) return false;
  if (request.headers.get("next-action") !== null) return false;
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return false;
  }
  if (url.origin !== origin || Array.from(url.searchParams.keys()).some((key) => key !== "_rsc")) return false;
  return !isNeverCachedPath(url.pathname) && !url.pathname.startsWith("/_next/");
}

export function isPagePayload(response: SwResponseLike): boolean {
  if (response.status !== 200 || response.type !== "basic" || response.redirected) return false;
  if (carriesAuthNoStore(response.headers)) return false;
  return (response.headers.get("content-type") || "").toLowerCase().startsWith("text/x-component");
}

export function classifyRequest(request: SwRequestLike, origin: string): SwStrategy {
  if (request.method !== "GET") return "bypass";
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return "bypass";
  }
  if (url.origin !== origin) return "bypass";
  if (url.protocol !== "https:" && url.protocol !== "http:") return "bypass";
  if (request.headers.get("range") !== null) return "bypass";
  if (request.headers.get("authorization") !== null) return "bypass";
  if (isRscRequest(url, request.headers)) return "bypass";
  const isDocument = request.mode === "navigate" && (request.destination === "document" || request.destination === "");
  if (hasOfflineFallbackOnly(url.pathname)) return isDocument ? "network" : "bypass";
  if (isNeverCachedPath(url.pathname)) return "bypass";
  if (isStaticAssetPath(url.pathname)) return "static";
  if (url.pathname.startsWith("/_next/")) return "bypass";
  return isDocument ? "navigation" : "bypass";
}

export const NEXT_DYNAMIC_CACHE_CONTROL = "private, no-cache, no-store, max-age=0, must-revalidate";

function hasNoStoreOrPrivate(cacheControl: string): boolean {
  return /(^|[\s,])(no-store|private)($|[\s,=])/.test(cacheControl);
}

function carriesAuthNoStore(headers: SwHeaders): boolean {
  const pragma = (headers.get("pragma") || "").toLowerCase();
  const expires = (headers.get("expires") || "").trim();
  return pragma.indexOf("no-cache") !== -1 || expires === "0";
}

export function isNextDynamicShell(headers: SwHeaders): boolean {
  const cacheControl = (headers.get("cache-control") || "").trim().toLowerCase();
  return cacheControl === NEXT_DYNAMIC_CACHE_CONTROL && !carriesAuthNoStore(headers);
}

export function isCacheableResponse(response: SwResponseLike, strategy: SwStrategy): boolean {
  if (strategy === "bypass" || strategy === "network") return false;
  if (response.status !== 200) return false;
  if (response.type !== "basic") return false;
  if (response.redirected) return false;
  if ((response.headers.get("vary") || "").indexOf("*") !== -1) return false;
  const cacheControl = (response.headers.get("cache-control") || "").toLowerCase();
  if (strategy === "static") return !hasNoStoreOrPrivate(cacheControl);
  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  if (!contentType.startsWith("text/html")) return false;
  if (carriesAuthNoStore(response.headers)) return false;
  return !hasNoStoreOrPrivate(cacheControl) || isNextDynamicShell(response.headers);
}

export function shellCacheKey(requestUrl: string): string {
  const url = new URL(requestUrl);
  return url.origin + url.pathname;
}

export function pagePayloadKey(requestUrl: string): string {
  return shellCacheKey(requestUrl) + "?_rsc";
}

export function isWarmableUrl(candidate: unknown, origin: string): boolean {
  if (typeof candidate !== "string" || candidate.length === 0 || candidate.length > 512) return false;
  let url: URL;
  try {
    url = new URL(candidate, origin);
  } catch {
    return false;
  }
  if (url.origin !== origin || url.search !== "" || url.hash !== "") return false;
  if (isNeverCachedPath(url.pathname) || url.pathname.startsWith("/_next/")) return false;
  return !isStaticAssetPath(url.pathname);
}

export function isObsoleteCache(name: string): boolean {
  return name.startsWith(CACHE_PREFIX) && !name.startsWith(OTA_CACHE_PREFIX) && CURRENT_CACHES.indexOf(name) === -1;
}

export const OTA_CACHE_PREFIX = CACHE_PREFIX + "ota-";
export const OTA_STATE_CACHE = OTA_CACHE_PREFIX + "state";
export const OTA_MANIFEST_PATH = "/ota/manifest.json";
export const OTA_MAX_FAILED_BOOTS = 2;
export const OTA_BLOCK_MS = 24 * 60 * 60 * 1000;
const OTA_MAX_ASSETS = 1000;

export type OtaBuild = { id: string; version: string; commit: string; builtAt: string };

export type OtaManifest = OtaBuild & { channel: string; minNativeApi: number; assets: Record<string, string> };

export type OtaState = {
  channel: string;
  nativeApi: number;
  confirmed: OtaBuild | null;
  staged: OtaBuild | null;
  blocked: Record<string, number>;
  attempt: { id: string; count: number } | null;
};

export type OtaStatus = "current" | "available" | "ready" | "installing" | "rolled-back" | "incompatible";

export type OtaBoot = { serve: "network" | "confirmed"; state: OtaState };

export function emptyOtaState(channel: string, nativeApi: number): OtaState {
  return { channel, nativeApi, confirmed: null, staged: null, blocked: {}, attempt: null };
}

export function otaBundleCache(id: string): string {
  return OTA_CACHE_PREFIX + "bundle-" + id;
}

export function parseOtaManifest(value: unknown): OtaManifest | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string, unknown>;
  if (data.schema !== 1) return null;
  const { id, version, commit, builtAt, channel, minNativeApi, assets } = data;
  if (typeof id !== "string" || !/^[a-z0-9-]{3,64}$/.test(id)) return null;
  if (typeof version !== "string" || typeof commit !== "string" || typeof channel !== "string") return null;
  if (typeof builtAt !== "string" || !(Date.parse(builtAt) > 0)) return null;
  if (typeof minNativeApi !== "number" || !Number.isInteger(minNativeApi) || minNativeApi < 1) return null;
  if (!assets || typeof assets !== "object") return null;
  const entries = Object.entries(assets);
  if (entries.length === 0 || entries.length > OTA_MAX_ASSETS) return null;
  for (const [path, hash] of entries) {
    if (!/^\/_next\/static\/[\w./~-]+$/.test(path) || path.indexOf("..") !== -1) return null;
    if (typeof hash !== "string" || !/^[0-9a-f]{64}$/.test(hash)) return null;
  }
  return { id, version, commit, builtAt, channel, minNativeApi, assets: Object.fromEntries(entries) as Record<string, string> };
}

export function isOtaBlocked(state: OtaState, id: string, now: number): boolean {
  const since = Object.hasOwn(state.blocked, id) ? state.blocked[id] : undefined;
  return since !== undefined && now - since < OTA_BLOCK_MS;
}

export function decideOtaBoot(state: OtaState, id: string, minNativeApi: number, now: number): OtaBoot {
  if (!state.confirmed || state.confirmed.id === id) return { serve: "network", state };
  if (minNativeApi > state.nativeApi || isOtaBlocked(state, id, now)) return { serve: "confirmed", state };
  const count = state.attempt && state.attempt.id === id ? state.attempt.count : 0;
  if (count >= OTA_MAX_FAILED_BOOTS) {
    return { serve: "confirmed", state: { ...state, attempt: null, staged: null, blocked: { [id]: now } } };
  }
  return { serve: "network", state: { ...state, attempt: { id, count: count + 1 } } };
}

export function otaStatus(state: OtaState, latest: OtaManifest, runningId: string, now: number): OtaStatus {
  if (state.confirmed && state.confirmed.id === latest.id) return latest.id === runningId ? "current" : "ready";
  if (latest.minNativeApi > state.nativeApi) return "incompatible";
  if (isOtaBlocked(state, latest.id, now)) return "rolled-back";
  if (latest.id === runningId) return "installing";
  return state.staged && state.staged.id === latest.id ? "ready" : "available";
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export const OFFLINE_PAGE_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

export function offlinePageHtml(pathname: string): string {
  const retry = escapeHtml(pathname.startsWith("/") && !pathname.startsWith("//") ? pathname : "/");
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">' +
    '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#f6f7f8">' +
    '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0d0e11">' +
    '<meta name="robots" content="noindex"><title>Offline · Vault</title><style>' +
    ":root{color-scheme:light dark;--bg:oklch(0.982 0.004 255);--fg:oklch(0.19 0.02 262);--card:oklch(1 0 0);" +
    "--muted:oklch(0.5 0.016 260);--border:oklch(0.918 0.007 258);--primary:oklch(0.47 0.18 277);--primary-fg:oklch(0.985 0.004 250)}" +
    "@media (prefers-color-scheme:dark){:root{--bg:oklch(0.16 0.01 260);--fg:oklch(0.96 0.005 250);--card:oklch(0.205 0.012 260);" +
    "--muted:oklch(0.7 0.012 255);--border:oklch(1 0 0 / 9%);--primary:oklch(0.8 0.11 280);--primary-fg:oklch(0.18 0.035 265)}}" +
    "*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:max(16px,env(safe-area-inset-top)) 16px max(16px,env(safe-area-inset-bottom));" +
    "background:var(--bg);color:var(--fg);font-family:ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif;-webkit-font-smoothing:antialiased}" +
    "main{width:100%;max-width:400px;border:1px solid var(--border);border-radius:12px;background:var(--card);padding:24px;text-align:center}" +
    ".mark{display:inline-flex;width:40px;height:40px;align-items:center;justify-content:center;border-radius:10px;background:var(--primary);color:var(--primary-fg)}" +
    "h1{margin:16px 0 6px;font-size:18px;font-weight:600;letter-spacing:-0.01em}p{margin:0;font-size:14px;line-height:1.55;color:var(--muted)}" +
    ".actions{display:flex;flex-direction:column;gap:8px;margin-top:20px}" +
    "a{display:flex;min-height:44px;align-items:center;justify-content:center;border-radius:8px;font-size:14px;font-weight:500;text-decoration:none}" +
    ".primary{background:var(--primary);color:var(--primary-fg)}.secondary{border:1px solid var(--border);color:var(--fg)}" +
    "a:focus-visible{outline:2px solid var(--primary);outline-offset:2px}" +
    "</style></head><body><main>" +
    '<span class="mark" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M2 2l20 20"/><path d="M5.78 5.78A6 6 0 0 0 7 17h10"/><path d="M21 15.3A4.5 4.5 0 0 0 17.5 9h-1.79A7 7 0 0 0 9.4 4.6"/></svg></span>' +
    "<h1>You're offline</h1>" +
    "<p>This page isn't saved on this device. Reconnect to open it.</p>" +
    '<div class="actions"><a class="primary" href="' +
    retry +
    '">Try again</a>' +
    (retry === "/" ? "" : '<a class="secondary" href="/">Go to overview</a>') +
    "</div>" +
    "</main></body></html>"
  );
}
