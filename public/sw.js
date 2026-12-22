/* Vault service worker. Caches static assets; caches page shells while offline access is on, and in the Android app as update bundles; never vault data. */
"use strict";

// <sw-rules> generated from lib/pwa/sw-rules.ts — kept identical by tests/pwa/sw-sync.test.ts
const SW_VERSION = "v1";
const CACHE_PREFIX = "vault-";
const SHELL_CACHE = CACHE_PREFIX + "shell-" + SW_VERSION;
const STATIC_CACHE = CACHE_PREFIX + "static-" + SW_VERSION;
const PAYLOAD_CACHE = CACHE_PREFIX + "shell-rsc-" + SW_VERSION;
const SHELL_CACHE_PREFIX = CACHE_PREFIX + "shell-";
const CURRENT_CACHES = [SHELL_CACHE, STATIC_CACHE, PAYLOAD_CACHE];
const MAX_SHELL_ENTRIES = 40;
const MAX_STATIC_ENTRIES = 300;
const NAVIGATION_TIMEOUT_MS = 3000;
const NEVER_CACHE_PREFIXES = ["/api", "/s", "/login"];
const OFFLINE_FALLBACK_PREFIXES = ["/login"];
const NEVER_CACHE_EXACT = ["/sw.js", "/manifest.webmanifest", "/ota/manifest.json"];
const STATIC_PREFIXES = ["/_next/static/", "/icons/", "/pdfjs/"];
const STATIC_EXACT = ["/favicon.ico"];
function matchesRoute(pathname, route) {
    return pathname === route || pathname.startsWith(route + "/");
}
function isNeverCachedPath(pathname) {
    if (NEVER_CACHE_EXACT.indexOf(pathname) !== -1)
        return true;
    return NEVER_CACHE_PREFIXES.some((route) => matchesRoute(pathname, route));
}
function hasOfflineFallbackOnly(pathname) {
    return OFFLINE_FALLBACK_PREFIXES.some((route) => matchesRoute(pathname, route));
}
function isImmutableAssetPath(pathname) {
    return pathname.startsWith("/_next/static/");
}
function isStaticAssetPath(pathname) {
    if (STATIC_EXACT.indexOf(pathname) !== -1)
        return true;
    return STATIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}
function isRscRequest(url, headers) {
    return (url.searchParams.has("_rsc") ||
        headers.get("rsc") !== null ||
        headers.get("next-router-prefetch") !== null ||
        headers.get("next-action") !== null);
}
function isPageTransition(request, origin) {
    if (request.method !== "GET" || request.headers.get("rsc") !== "1")
        return false;
    if (request.headers.get("next-router-prefetch") !== null || request.headers.get("next-router-segment-prefetch") !== null)
        return false;
    if (request.headers.get("next-action") !== null)
        return false;
    let url;
    try {
        url = new URL(request.url);
    }
    catch {
        return false;
    }
    if (url.origin !== origin || Array.from(url.searchParams.keys()).some((key) => key !== "_rsc"))
        return false;
    return !isNeverCachedPath(url.pathname) && !url.pathname.startsWith("/_next/");
}
function isPagePayload(response) {
    if (response.status !== 200 || response.type !== "basic" || response.redirected)
        return false;
    if (carriesAuthNoStore(response.headers))
        return false;
    return (response.headers.get("content-type") || "").toLowerCase().startsWith("text/x-component");
}
function classifyRequest(request, origin) {
    if (request.method !== "GET")
        return "bypass";
    let url;
    try {
        url = new URL(request.url);
    }
    catch {
        return "bypass";
    }
    if (url.origin !== origin)
        return "bypass";
    if (url.protocol !== "https:" && url.protocol !== "http:")
        return "bypass";
    if (request.headers.get("range") !== null)
        return "bypass";
    if (request.headers.get("authorization") !== null)
        return "bypass";
    if (isRscRequest(url, request.headers))
        return "bypass";
    const isDocument = request.mode === "navigate" && (request.destination === "document" || request.destination === "");
    if (hasOfflineFallbackOnly(url.pathname))
        return isDocument ? "network" : "bypass";
    if (isNeverCachedPath(url.pathname))
        return "bypass";
    if (isStaticAssetPath(url.pathname))
        return "static";
    if (url.pathname.startsWith("/_next/"))
        return "bypass";
    return isDocument ? "navigation" : "bypass";
}
const NEXT_DYNAMIC_CACHE_CONTROL = "private, no-cache, no-store, max-age=0, must-revalidate";
function hasNoStoreOrPrivate(cacheControl) {
    return /(^|[\s,])(no-store|private)($|[\s,=])/.test(cacheControl);
}
function carriesAuthNoStore(headers) {
    const pragma = (headers.get("pragma") || "").toLowerCase();
    const expires = (headers.get("expires") || "").trim();
    return pragma.indexOf("no-cache") !== -1 || expires === "0";
}
function isNextDynamicShell(headers) {
    const cacheControl = (headers.get("cache-control") || "").trim().toLowerCase();
    return cacheControl === NEXT_DYNAMIC_CACHE_CONTROL && !carriesAuthNoStore(headers);
}
function isCacheableResponse(response, strategy) {
    if (strategy === "bypass" || strategy === "network")
        return false;
    if (response.status !== 200)
        return false;
    if (response.type !== "basic")
        return false;
    if (response.redirected)
        return false;
    if ((response.headers.get("vary") || "").indexOf("*") !== -1)
        return false;
    const cacheControl = (response.headers.get("cache-control") || "").toLowerCase();
    if (strategy === "static")
        return !hasNoStoreOrPrivate(cacheControl);
    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    if (!contentType.startsWith("text/html"))
        return false;
    if (carriesAuthNoStore(response.headers))
        return false;
    return !hasNoStoreOrPrivate(cacheControl) || isNextDynamicShell(response.headers);
}
function shellCacheKey(requestUrl) {
    const url = new URL(requestUrl);
    return url.origin + url.pathname;
}
function pagePayloadKey(requestUrl) {
    return shellCacheKey(requestUrl) + "?_rsc";
}
function isWarmableUrl(candidate, origin) {
    if (typeof candidate !== "string" || candidate.length === 0 || candidate.length > 512)
        return false;
    let url;
    try {
        url = new URL(candidate, origin);
    }
    catch {
        return false;
    }
    if (url.origin !== origin || url.search !== "" || url.hash !== "")
        return false;
    if (isNeverCachedPath(url.pathname) || url.pathname.startsWith("/_next/"))
        return false;
    return !isStaticAssetPath(url.pathname);
}
function isObsoleteCache(name) {
    return name.startsWith(CACHE_PREFIX) && !name.startsWith(OTA_CACHE_PREFIX) && CURRENT_CACHES.indexOf(name) === -1;
}
const OTA_CACHE_PREFIX = CACHE_PREFIX + "ota-";
const OTA_STATE_CACHE = OTA_CACHE_PREFIX + "state";
const OTA_MANIFEST_PATH = "/ota/manifest.json";
const OTA_MAX_FAILED_BOOTS = 2;
const OTA_BLOCK_MS = 24 * 60 * 60 * 1000;
const OTA_MAX_ASSETS = 1000;
function emptyOtaState(channel, nativeApi) {
    return { channel, nativeApi, confirmed: null, staged: null, blocked: {}, attempt: null };
}
function otaBundleCache(id) {
    return OTA_CACHE_PREFIX + "bundle-" + id;
}
function parseOtaManifest(value) {
    if (!value || typeof value !== "object")
        return null;
    const data = value;
    if (data.schema !== 1)
        return null;
    const { id, version, commit, builtAt, channel, minNativeApi, assets } = data;
    if (typeof id !== "string" || !/^[a-z0-9-]{3,64}$/.test(id))
        return null;
    if (typeof version !== "string" || typeof commit !== "string" || typeof channel !== "string")
        return null;
    if (typeof builtAt !== "string" || !(Date.parse(builtAt) > 0))
        return null;
    if (typeof minNativeApi !== "number" || !Number.isInteger(minNativeApi) || minNativeApi < 1)
        return null;
    if (!assets || typeof assets !== "object")
        return null;
    const entries = Object.entries(assets);
    if (entries.length === 0 || entries.length > OTA_MAX_ASSETS)
        return null;
    for (const [path, hash] of entries) {
        if (!/^\/_next\/static\/[\w./~-]+$/.test(path) || path.indexOf("..") !== -1)
            return null;
        if (typeof hash !== "string" || !/^[0-9a-f]{64}$/.test(hash))
            return null;
    }
    return { id, version, commit, builtAt, channel, minNativeApi, assets: Object.fromEntries(entries) };
}
function isOtaBlocked(state, id, now) {
    const since = Object.hasOwn(state.blocked, id) ? state.blocked[id] : undefined;
    return since !== undefined && now - since < OTA_BLOCK_MS;
}
function decideOtaBoot(state, id, minNativeApi, now) {
    if (!state.confirmed || state.confirmed.id === id)
        return { serve: "network", state };
    if (minNativeApi > state.nativeApi || isOtaBlocked(state, id, now))
        return { serve: "confirmed", state };
    const count = state.attempt && state.attempt.id === id ? state.attempt.count : 0;
    if (count >= OTA_MAX_FAILED_BOOTS) {
        return { serve: "confirmed", state: { ...state, attempt: null, staged: null, blocked: { [id]: now } } };
    }
    return { serve: "network", state: { ...state, attempt: { id, count: count + 1 } } };
}
function otaStatus(state, latest, runningId, now) {
    if (state.confirmed && state.confirmed.id === latest.id)
        return latest.id === runningId ? "current" : "ready";
    if (latest.minNativeApi > state.nativeApi)
        return "incompatible";
    if (isOtaBlocked(state, latest.id, now))
        return "rolled-back";
    if (latest.id === runningId)
        return "installing";
    return state.staged && state.staged.id === latest.id ? "ready" : "available";
}
function escapeHtml(value) {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}
const OFFLINE_PAGE_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
function offlinePageHtml(pathname) {
    const retry = escapeHtml(pathname.startsWith("/") && !pathname.startsWith("//") ? pathname : "/");
    return ('<!doctype html><html lang="en"><head><meta charset="utf-8">' +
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
        "</main></body></html>");
}
// </sw-rules>

const OFFLINE_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "Content-Security-Policy": OFFLINE_PAGE_CSP,
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

const OTA_STATE_KEY = self.location.origin + "/__ota/state";
const OTA_MANIFEST_KEY = self.location.origin + "/__ota/manifest";
const OTA_CLIENT_KEY = self.location.origin + "/__ota/client";
const OTA_DOWNLOADS = 6;
const OTA_MANIFEST_WAIT_MS = 4000;
let otaPending = null;
let otaQueue = Promise.resolve();

function otaRun(task) {
  const result = otaQueue.then(task);
  otaQueue = result.catch(() => undefined);
  return result;
}

async function readOtaState() {
  if (!(await caches.has(OTA_STATE_CACHE))) return null;
  const stored = await (await caches.open(OTA_STATE_CACHE)).match(OTA_STATE_KEY);
  return stored ? stored.json().catch(() => null) : null;
}

async function writeOtaState(state) {
  await (await caches.open(OTA_STATE_CACHE)).put(OTA_STATE_KEY, new Response(JSON.stringify(state)));
}

function otaBuildOf(manifest) {
  return { id: manifest.id, version: manifest.version, commit: manifest.commit, builtAt: manifest.builtAt };
}

async function fetchOtaManifest() {
  const response = await fetch(self.location.origin + OTA_MANIFEST_PATH, { cache: "no-store", credentials: "omit", redirect: "error" });
  const manifest = response.status === 200 ? parseOtaManifest(await response.json()) : null;
  if (!manifest) throw new Error("invalid-manifest");
  return manifest;
}

async function sha256(response) {
  const digest = await crypto.subtle.digest("SHA-256", await response.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function bundleMatch(build, key) {
  if (!build || !(await caches.has(otaBundleCache(build.id)))) return undefined;
  return (await caches.open(otaBundleCache(build.id))).match(key);
}

async function bundleManifest(build) {
  const stored = await bundleMatch(build, OTA_MANIFEST_KEY);
  return stored ? stored.json() : null;
}

async function stagePagePayload(cache, manifest, url) {
  const key = pagePayloadKey(url);
  const response = await fetch(key, { credentials: "same-origin", redirect: "follow", cache: "no-cache", headers: { RSC: "1" } });
  if (!isPagePayload(response)) return;
  if (response.headers.get("x-vault-build") !== manifest.id) throw new Error("build-changed");
  await cache.put(key, response);
}

async function stageBundle(manifest, urls) {
  const origin = self.location.origin;
  const cache = await caches.open(otaBundleCache(manifest.id));
  const existing = await caches.open(STATIC_CACHE);
  const queue = Object.entries(manifest.assets);

  const download = async () => {
    for (let entry = queue.shift(); entry; entry = queue.shift()) {
      const [path, hash] = entry;
      const key = origin + path;
      const saved = await cache.match(key);
      if (saved && (await sha256(saved)) === hash) continue;
      const reusable = await existing.match(key);
      if (reusable && (await sha256(reusable.clone())) === hash) {
        await cache.put(key, reusable);
        continue;
      }
      const response = await fetch(key, { cache: "no-cache", credentials: "same-origin", redirect: "error" });
      if (!isCacheableResponse(response, "static") || (await sha256(response.clone())) !== hash) throw new Error("integrity");
      await cache.put(key, response);
    }
  };
  await Promise.all(Array.from({ length: OTA_DOWNLOADS }, download));

  const shells = Array.from(new Set(urls.filter((url) => isWarmableUrl(url, origin)))).slice(0, MAX_SHELL_ENTRIES);
  for (const shell of shells) {
    const url = new URL(shell, origin).href;
    const response = await fetch(url, { credentials: "same-origin", redirect: "follow", cache: "no-cache" });
    if (!isCacheableResponse(response, "navigation")) continue;
    if (response.headers.get("x-vault-build") !== manifest.id) throw new Error("build-changed");
    await cache.put(shellCacheKey(url), response);
    await stagePagePayload(cache, manifest, url);
  }
  if (!(await cache.match(origin + "/"))) throw new Error("no-shell");
  await cache.put(OTA_MANIFEST_KEY, new Response(JSON.stringify(manifest)));
}

async function pruneBundles(state) {
  const keep = [OTA_STATE_CACHE];
  if (state.confirmed) keep.push(otaBundleCache(state.confirmed.id));
  if (state.staged) keep.push(otaBundleCache(state.staged.id));
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name.startsWith(OTA_CACHE_PREFIX) && keep.indexOf(name) === -1).map((name) => caches.delete(name)));
}

async function loadOtaState(data) {
  const state = (await readOtaState()) || emptyOtaState(data.channel, data.nativeApi);
  return { ...state, channel: data.channel, nativeApi: data.nativeApi };
}

async function channelManifest(data) {
  const manifest = await fetchOtaManifest();
  if (manifest.channel !== data.channel) throw new Error("wrong-channel");
  return manifest;
}

async function requireOtaState() {
  const state = await readOtaState();
  if (!state) throw new Error("cleared");
  return state;
}

function otaResult(state, manifest, data) {
  return { status: otaStatus(state, manifest, data.runningId, Date.now()), latest: otaBuildOf(manifest), confirmed: state.confirmed };
}

async function otaCheck(data) {
  const manifest = await channelManifest(data);
  let state = await loadOtaState(data);
  if (state.staged && !(await bundleManifest(state.staged))) state = { ...state, staged: null };
  await writeOtaState(state);
  return otaResult(state, manifest, data);
}

function isStorageFull(error) {
  const name = error && error.name;
  return name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED";
}

function releaseFullStorage(manifest) {
  return async (error) => {
    if (!isStorageFull(error)) throw error;
    await caches.delete(otaBundleCache(manifest.id)).catch(() => false);
    throw new Error("storage-full");
  };
}

async function otaStage(data) {
  const manifest = await channelManifest(data);
  let state = await requireOtaState();
  if (otaStatus(state, manifest, data.runningId, Date.now()) === "available") {
    await stageBundle(manifest, data.urls).catch(releaseFullStorage(manifest));
    state = { ...(await requireOtaState()), staged: otaBuildOf(manifest) };
    await writeOtaState(state);
    await pruneBundles(state);
  }
  return otaResult(state, manifest, data);
}

async function otaConfirm(data) {
  let state = { ...(await loadOtaState(data)), attempt: null };
  await writeOtaState(state);
  if (state.confirmed && state.confirmed.id === data.runningId && (await bundleManifest(state.confirmed))) {
    return { confirmed: state.confirmed };
  }
  let build = state.staged && state.staged.id === data.runningId && (await bundleManifest(state.staged)) ? state.staged : null;
  if (!build) {
    const manifest = await channelManifest(data);
    if (manifest.id !== data.runningId) return { confirmed: state.confirmed };
    await stageBundle(manifest, data.urls);
    build = otaBuildOf(manifest);
  }
  state = { ...(await requireOtaState()), confirmed: build, staged: null, blocked: {}, attempt: null };
  await writeOtaState(state);
  otaPending = null;
  await pruneBundles(state);
  return { confirmed: state.confirmed };
}

async function otaReport(data, failed) {
  const state = await readOtaState();
  if (!state || !state.confirmed || state.confirmed.id === data.runningId) return {};
  await writeOtaState({ ...state, attempt: failed ? { id: data.runningId, count: OTA_MAX_FAILED_BOOTS } : null });
  return {};
}

const OTA_HANDLERS = {
  OTA_CHECK: otaCheck,
  OTA_STAGE: otaStage,
  OTA_CONFIRM: otaConfirm,
  OTA_CANCEL: (data) => otaReport(data, false),
  OTA_FAIL: (data) => otaReport(data, true),
};

function isOtaMessage(data) {
  return (
    Object.hasOwn(OTA_HANDLERS, data.type) &&
    typeof data.runningId === "string" &&
    typeof data.channel === "string" &&
    Number.isInteger(data.nativeApi) &&
    Array.isArray(data.urls)
  );
}

async function confirmedShell(state, requestUrl) {
  return state ? bundleMatch(state.confirmed, shellCacheKey(requestUrl)) : undefined;
}

async function rollbackResponse(state, request) {
  const shell = await confirmedShell(state, request.url);
  if (shell) return shell;
  const home = self.location.origin + "/";
  return (await bundleMatch(state.confirmed, home)) ? Response.redirect(home, 302) : undefined;
}

async function gateNavigation(event, response) {
  const state = await readOtaState();
  if (!state) return response;
  if (response.status >= 500) return (await confirmedShell(state, event.request.url)) || response;
  const build = response.headers.get("x-vault-build");
  if (!build || response.status !== 200) return response;
  const decision = decideOtaBoot(state, build, Number(response.headers.get("x-vault-min-native")) || 1, Date.now());
  if (decision.serve === "confirmed") {
    const fallback = await rollbackResponse(state, event.request);
    if (!fallback) return response;
    if (decision.state !== state) await writeOtaState(decision.state);
    return fallback;
  }
  if (decision.state !== state) await writeOtaState(decision.state);
  if (state.confirmed && state.confirmed.id !== build && !(state.staged && state.staged.id === build)) {
    otaPending = fetchOtaManifest().catch(() => null);
  }
  return response;
}

async function readOtaClient() {
  if (!(await caches.has(OTA_STATE_CACHE))) return null;
  const stored = await (await caches.open(OTA_STATE_CACHE)).match(OTA_CLIENT_KEY);
  return stored ? stored.json().catch(() => null) : null;
}

async function noteOtaClient(source, build) {
  if (!source || !source.id) return;
  const known = await readOtaClient();
  if (known && known.id === source.id && known.build === build) return;
  if (!(await caches.has(OTA_STATE_CACHE))) return;
  await (await caches.open(OTA_STATE_CACHE)).put(OTA_CLIENT_KEY, new Response(JSON.stringify({ id: source.id, build })));
}

async function pinnedPayload(event, build) {
  const client = await readOtaClient();
  if (!client || client.id !== event.clientId || client.build === build) return undefined;
  const state = await readOtaState();
  if (!state || !state.confirmed || state.confirmed.id !== client.build) return undefined;
  return bundleMatch(state.confirmed, pagePayloadKey(event.request.url));
}

async function offlinePayload(event) {
  if (!(await isShellEnabled())) return undefined;
  const key = pagePayloadKey(event.request.url);
  const client = await readOtaClient();
  const state = await readOtaState();
  if (client && client.id === event.clientId && state && state.confirmed && state.confirmed.id === client.build) {
    const bundled = await bundleMatch(state.confirmed, key);
    if (bundled) return bundled;
  }
  if (await caches.has(PAYLOAD_CACHE)) {
    const saved = await (await caches.open(PAYLOAD_CACHE)).match(key);
    if (saved) return saved;
  }
  return state ? bundleMatch(state.confirmed, key) : undefined;
}

async function handlePageTransition(event) {
  let response;
  try {
    response = await fetch(event.request);
  } catch (error) {
    const saved = await offlinePayload(event).catch(() => undefined);
    if (saved) return saved;
    throw error;
  }
  const build = response.headers.get("x-vault-build");
  if (!build || !isPagePayload(response)) return response;
  return (await pinnedPayload(event, build).catch(() => undefined)) || response;
}

async function expectedHash(path) {
  const state = await readOtaState();
  if (!state) return undefined;
  for (const build of [state.confirmed, state.staged]) {
    const manifest = await bundleManifest(build);
    if (manifest && Object.hasOwn(manifest.assets, path)) return { id: manifest.id, hash: manifest.assets[path] };
  }
  if (!otaPending) return undefined;
  const manifest = await Promise.race([otaPending, new Promise((resolve) => setTimeout(() => resolve(null), OTA_MANIFEST_WAIT_MS))]);
  return manifest && Object.hasOwn(manifest.assets, path) ? { id: manifest.id, hash: manifest.assets[path] } : undefined;
}

async function bundledAsset(path) {
  const state = await readOtaState();
  if (!state) return undefined;
  const key = self.location.origin + path;
  return (await bundleMatch(state.confirmed, key)) || (await bundleMatch(state.staged, key));
}

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let index = 0; index < keys.length - maxEntries; index += 1) {
    await cache.delete(keys[index]);
  }
}

async function isShellEnabled() {
  return caches.has(SHELL_CACHE);
}

async function storeShell(url, response) {
  if (await isShellEnabled()) await storeResponse(SHELL_CACHE, shellCacheKey(url), response, MAX_SHELL_ENTRIES);
}

async function carryShellOptIn() {
  const names = await caches.keys();
  if (names.some((name) => name.startsWith(SHELL_CACHE_PREFIX))) await caches.open(SHELL_CACHE);
}

async function storeResponse(cacheName, key, response, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    await cache.put(key, response);
    await trimCache(cacheName, maxEntries);
  } catch {
    return;
  }
}

const WARM_FETCH = { credentials: "same-origin", redirect: "follow", cache: "no-cache" };

function isTransientRefusal(response) {
  if (response.status >= 500) return true;
  return response.status === 200 && !response.redirected && carriesAuthNoStore(response.headers);
}

async function warmPage(url) {
  const response = await fetch(url, WARM_FETCH);
  if (!isCacheableResponse(response, "navigation")) return isTransientRefusal(response) ? "failed" : "skipped";
  await storeShell(url, response);
  const key = pagePayloadKey(url);
  const payload = await fetch(key, { ...WARM_FETCH, headers: { RSC: "1" } });
  if (!isPagePayload(payload)) return isTransientRefusal(payload) ? "failed" : "saved";
  if (await isShellEnabled()) await storeResponse(PAYLOAD_CACHE, key, payload, MAX_SHELL_ENTRIES);
  return "saved";
}

async function warmUrls(urls) {
  const origin = self.location.origin;
  const unique = Array.from(new Set(urls.filter((url) => isWarmableUrl(url, origin)))).slice(0, MAX_SHELL_ENTRIES);
  const result = { saved: 0, failed: 0 };
  for (let index = 0; index < unique.length; index += 1) {
    if (!(await isShellEnabled())) {
      result.failed += unique.length - index;
      break;
    }
    const url = new URL(unique[index], origin).href;
    let outcome = await warmPage(url).catch(() => "failed");
    if (outcome === "failed" && (await isShellEnabled())) outcome = await warmPage(url).catch(() => "failed");
    if (outcome === "saved") result.saved += 1;
    else if (outcome === "failed") result.failed += 1;
  }
  return result;
}

async function clearAllCaches() {
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX)).map((name) => caches.delete(name)));
}

function offlineResponse(request) {
  return new Response(offlinePageHtml(new URL(request.url).pathname), { status: 503, headers: OFFLINE_HEADERS });
}

async function fetchNavigation(event) {
  const preload = event.preloadResponse ? await event.preloadResponse : undefined;
  return preload || fetch(event.request);
}

async function handleNetworkNavigation(event) {
  try {
    return await fetchNavigation(event);
  } catch {
    return offlineResponse(event.request);
  }
}

async function networkNavigation(event) {
  const response = await fetchNavigation(event);
  const gated = await gateNavigation(event, response).catch(() => response);
  if (gated === response && isCacheableResponse(response, "navigation")) {
    event.waitUntil(storeShell(event.request.url, response.clone()));
  }
  return gated;
}

async function savedShell(url) {
  if (!(await isShellEnabled())) return undefined;
  const bundled = await readOtaState()
    .then((state) => confirmedShell(state, url))
    .catch(() => undefined);
  if (bundled) return bundled;
  const cache = await caches.open(SHELL_CACHE);
  return (await cache.match(shellCacheKey(url))) || undefined;
}

async function handleNavigation(event) {
  const request = event.request;
  const network = networkNavigation(event);
  event.waitUntil(network.catch(() => undefined));
  const saved = await savedShell(request.url).catch(() => undefined);
  if (!saved) {
    try {
      return await network;
    } catch {
      return offlineResponse(request);
    }
  }
  let timer;
  const outcome = await Promise.race([
    network.then(
      (response) => response,
      () => saved,
    ),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(saved), NAVIGATION_TIMEOUT_MS);
    }),
  ]);
  clearTimeout(timer);
  return outcome;
}

async function handleStatic(event) {
  const request = event.request;
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  const path = new URL(request.url).pathname;
  const immutable = isImmutableAssetPath(path);
  if (cached && immutable) return cached;
  if (immutable) {
    const bundled = await bundledAsset(path).catch(() => undefined);
    if (bundled) return bundled;
  }
  const network = fetch(request)
    .then(async (response) => {
      if (isCacheableResponse(response, "static")) {
        const expected = immutable ? await expectedHash(path).catch(() => undefined) : undefined;
        if (expected && (await sha256(response.clone())) !== expected.hash) {
          event.waitUntil(otaRun(() => otaReport({ runningId: expected.id }, true)));
          return Response.error();
        }
        return storeResponse(STATIC_CACHE, request, response.clone(), MAX_STATIC_ENTRIES).then(() => response);
      }
      return response;
    })
    .catch(() => undefined);
  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  const response = await network;
  return response || Response.error();
}

const SHARE_TARGET_PATH = "/share-target";
const MAX_SHARE_LENGTH = 8000;

function isShareTarget(request) {
  if (request.method !== "POST" || request.mode !== "navigate") return false;
  const url = new URL(request.url);
  return url.origin === self.location.origin && url.pathname === SHARE_TARGET_PATH;
}

async function handleShareTarget(request) {
  const shared = new URLSearchParams();
  try {
    const form = await request.formData();
    for (const name of ["title", "text", "url"]) {
      const value = form.get(name);
      if (typeof value === "string" && value) shared.set(name, value.slice(0, MAX_SHARE_LENGTH));
    }
  } catch {
    return Response.redirect(new URL("/notes", self.location.origin).href, 303);
  }
  return Response.redirect(new URL("/notes#share&" + shared.toString(), self.location.origin).href, 303);
}

self.addEventListener("install", (event) => {
  event.waitUntil(carryShellOptIn().then(() => warmUrls(["/"])));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter(isObsoleteCache).map((name) => caches.delete(name)));
      if (self.registration.navigationPreload) {
        await self.registration.navigationPreload.enable().catch(() => undefined);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  if (isShareTarget(event.request)) {
    event.respondWith(handleShareTarget(event.request));
    return;
  }
  if (isPageTransition(event.request, self.location.origin)) {
    event.respondWith(handlePageTransition(event));
    return;
  }
  const strategy = classifyRequest(event.request, self.location.origin);
  if (strategy === "navigation") event.respondWith(handleNavigation(event));
  else if (strategy === "network") event.respondWith(handleNetworkNavigation(event));
  else if (strategy === "static") event.respondWith(handleStatic(event));
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object" || typeof data.type !== "string") return;
  const reply = (message) => {
    if (event.ports && event.ports[0]) event.ports[0].postMessage(message);
  };
  if (data.type === "SKIP_WAITING") {
    event.waitUntil(self.skipWaiting());
  } else if (data.type === "WARM_URLS" && Array.isArray(data.urls)) {
    event.waitUntil(
      caches
        .open(SHELL_CACHE)
        .then(() => warmUrls(data.urls.slice(0, MAX_SHELL_ENTRIES)))
        .then((result) => reply({ type: "WARMED", ...result })),
    );
  } else if (data.type === "CLEAR_CACHES") {
    event.waitUntil(clearAllCaches().then(() => reply({ type: "CLEARED" })));
  } else if (data.type === "GET_VERSION") {
    reply({ type: "VERSION", version: SW_VERSION });
  } else if (isOtaMessage(data)) {
    event.waitUntil(
      otaRun(async () => {
        const result = await OTA_HANDLERS[data.type](data);
        await noteOtaClient(event.source, data.runningId).catch(() => undefined);
        return result;
      }).then(
        (result) => reply({ type: "OTA", ok: true, ...result }),
        (error) => reply({ type: "OTA", ok: false, reason: String((error && error.message) || "failed").slice(0, 80) }),
      ),
    );
  }
});
