import { describe, expect, it } from "vitest";
import {
  classifyRequest,
  CURRENT_CACHES,
  escapeHtml,
  isCacheableResponse,
  isObsoleteCache,
  isWarmableUrl,
  NEXT_DYNAMIC_CACHE_CONTROL,
  offlinePageHtml,
  shellCacheKey,
  type SwRequestLike,
} from "@/lib/pwa/sw-rules";

const ORIGIN = "https://vault.example";

function req(path: string, init: Partial<Omit<SwRequestLike, "headers">> & { headers?: Record<string, string> } = {}): SwRequestLike {
  return {
    url: path.startsWith("http") ? path : ORIGIN + path,
    method: init.method ?? "GET",
    mode: init.mode ?? "navigate",
    destination: init.destination ?? "document",
    headers: new Headers(init.headers ?? {}),
  };
}

function res(init: { status?: number; type?: string; redirected?: boolean; headers?: Record<string, string> } = {}) {
  return {
    status: init.status ?? 200,
    type: init.type ?? "basic",
    redirected: init.redirected ?? false,
    headers: new Headers({ "content-type": "text/html; charset=utf-8", ...init.headers }),
  };
}

describe("classifyRequest", () => {
  it.each(["/", "/documents", "/passwords", "/settings", "/shared", "/bank-accounts/abc", "/documents?q=passport"])(
    "treats app navigation %s as navigation",
    (path) => expect(classifyRequest(req(path), ORIGIN)).toBe("navigation"),
  );

  it.each([
    "/api/shares",
    "/api",
    "/api/health",
    "/s/abc123",
    "/s",
    "/sw.js",
    "/manifest.webmanifest",
  ])("never handles %s", (path) => {
    expect(classifyRequest(req(path), ORIGIN)).toBe("bypass");
    expect(classifyRequest(req(path, { mode: "no-cors", destination: "script" }), ORIGIN)).toBe("bypass");
  });

  it.each(["/login", "/login?next=/"])("serves %s from the network only", (path) => {
    expect(classifyRequest(req(path), ORIGIN)).toBe("network");
    expect(classifyRequest(req(path, { mode: "no-cors", destination: "script" }), ORIGIN)).toBe("bypass");
    expect(classifyRequest(req(path, { method: "POST" }), ORIGIN)).toBe("bypass");
    expect(classifyRequest(req(path, { headers: { rsc: "1" } }), ORIGIN)).toBe("bypass");
    expect(isCacheableResponse(res(), "network")).toBe(false);
  });

  it("bypasses cross-origin, non-GET, ranged and authorised requests", () => {
    expect(classifyRequest(req("https://project.supabase.co/rest/v1/vault_items"), ORIGIN)).toBe("bypass");
    expect(classifyRequest(req("https://evil.example/_next/static/a.js", { mode: "no-cors" }), ORIGIN)).toBe("bypass");
    expect(classifyRequest(req("/", { method: "POST" }), ORIGIN)).toBe("bypass");
    expect(classifyRequest(req("/_next/static/a.js", { method: "HEAD" }), ORIGIN)).toBe("bypass");
    expect(classifyRequest(req("/_next/static/v.mp4", { headers: { range: "bytes=0-" } }), ORIGIN)).toBe("bypass");
    expect(classifyRequest(req("/", { headers: { authorization: "Bearer x" } }), ORIGIN)).toBe("bypass");
    expect(classifyRequest(req("not a url"), ORIGIN)).toBe("bypass");
  });

  it("bypasses RSC payloads, prefetches and server actions", () => {
    expect(classifyRequest(req("/documents?_rsc=abc", { mode: "cors", destination: "" }), ORIGIN)).toBe("bypass");
    expect(classifyRequest(req("/documents", { headers: { rsc: "1" } }), ORIGIN)).toBe("bypass");
    expect(classifyRequest(req("/documents", { headers: { "next-router-prefetch": "1" } }), ORIGIN)).toBe("bypass");
    expect(classifyRequest(req("/", { headers: { "next-action": "abc" } }), ORIGIN)).toBe("bypass");
  });

  it("uses the static strategy only for build assets, icons and PDF decoders", () => {
    expect(classifyRequest(req("/_next/static/chunks/app.js", { mode: "no-cors", destination: "script" }), ORIGIN)).toBe("static");
    expect(classifyRequest(req("/_next/static/css/app.css", { mode: "no-cors", destination: "style" }), ORIGIN)).toBe("static");
    expect(classifyRequest(req("/pdfjs/wasm/openjpeg.wasm", { mode: "cors", destination: "" }), ORIGIN)).toBe("static");
    expect(classifyRequest(req("/ocr/worker.min.js", { mode: "cors", destination: "" }), ORIGIN)).toBe("bypass");
    expect(classifyRequest(req("/icons/icon-192.png", { mode: "no-cors", destination: "image" }), ORIGIN)).toBe("static");
    expect(classifyRequest(req("/favicon.ico", { mode: "no-cors", destination: "image" }), ORIGIN)).toBe("static");
    expect(classifyRequest(req("/_next/image?url=x", { mode: "no-cors", destination: "image" }), ORIGIN)).toBe("bypass");
    expect(classifyRequest(req("/_next/webpack-hmr", { mode: "cors", destination: "" }), ORIGIN)).toBe("bypass");
    expect(classifyRequest(req("/documents", { mode: "cors", destination: "" }), ORIGIN)).toBe("bypass");
    expect(classifyRequest(req("/file.svg", { mode: "no-cors", destination: "image" }), ORIGIN)).toBe("bypass");
  });

  it("ignores frames and other non-document navigations", () => {
    expect(classifyRequest(req("/documents", { destination: "iframe" }), ORIGIN)).toBe("bypass");
  });
});

describe("isCacheableResponse", () => {
  it("accepts a plain 200 html page for navigation", () => {
    expect(isCacheableResponse(res(), "navigation")).toBe(true);
    expect(isCacheableResponse(res({ headers: { "cache-control": "public, max-age=0, must-revalidate" } }), "navigation")).toBe(true);
    expect(isCacheableResponse(res({ headers: { "cache-control": "s-maxage=31536000" } }), "navigation")).toBe(true);
  });

  it("rejects no-store, private, redirects, errors, opaque and vary *", () => {
    expect(isCacheableResponse(res({ headers: { "cache-control": "private, no-cache, no-store, must-revalidate, max-age=0" } }), "navigation")).toBe(false);
    expect(isCacheableResponse(res({ headers: { "cache-control": "no-store" } }), "static")).toBe(false);
    expect(isCacheableResponse(res({ headers: { "cache-control": "Private" } }), "navigation")).toBe(false);
    expect(isCacheableResponse(res({ redirected: true }), "navigation")).toBe(false);
    expect(isCacheableResponse(res({ status: 307 }), "navigation")).toBe(false);
    expect(isCacheableResponse(res({ status: 404 }), "navigation")).toBe(false);
    expect(isCacheableResponse(res({ status: 500 }), "static")).toBe(false);
    expect(isCacheableResponse(res({ type: "opaque", status: 0 }), "static")).toBe(false);
    expect(isCacheableResponse(res({ type: "cors" }), "static")).toBe(false);
    expect(isCacheableResponse(res({ headers: { vary: "*" } }), "navigation")).toBe(false);
    expect(isCacheableResponse(res(), "bypass")).toBe(false);
  });

  it("accepts Next's dynamic-render shell header for navigations only", () => {
    const nextShell = { "cache-control": NEXT_DYNAMIC_CACHE_CONTROL };
    expect(isCacheableResponse(res({ headers: nextShell }), "navigation")).toBe(true);
    expect(isCacheableResponse(res({ headers: nextShell }), "static")).toBe(false);
  });

  it("rejects navigations whose no-store came from the auth session refresh", () => {
    const supabase = { "cache-control": "private, no-cache, no-store, must-revalidate, max-age=0", expires: "0", pragma: "no-cache" };
    expect(isCacheableResponse(res({ headers: supabase }), "navigation")).toBe(false);
    expect(isCacheableResponse(res({ headers: { "cache-control": NEXT_DYNAMIC_CACHE_CONTROL, pragma: "no-cache" } }), "navigation")).toBe(false);
    expect(isCacheableResponse(res({ headers: { "cache-control": NEXT_DYNAMIC_CACHE_CONTROL, expires: "0" } }), "navigation")).toBe(false);
    expect(isCacheableResponse(res({ headers: { "cache-control": "no-store" } }), "navigation")).toBe(false);
  });

  it("keeps directives that only contain the words as substrings", () => {
    expect(isCacheableResponse(res({ headers: { "cache-control": "max-age=60, x-private-hint" } }), "static")).toBe(true);
  });

  it("requires html for navigations but not for static assets", () => {
    const json = res({ headers: { "content-type": "application/json" } });
    expect(isCacheableResponse(json, "navigation")).toBe(false);
    expect(isCacheableResponse(json, "static")).toBe(true);
  });
});

describe("helpers", () => {
  it("keys the shell cache by path only", () => {
    expect(shellCacheKey(ORIGIN + "/documents?q=passport#x")).toBe(ORIGIN + "/documents");
  });

  it("only warms same-origin app routes without query", () => {
    expect(isWarmableUrl("/documents", ORIGIN)).toBe(true);
    expect(isWarmableUrl(ORIGIN + "/", ORIGIN)).toBe(true);
    expect(isWarmableUrl("/documents?x=1", ORIGIN)).toBe(false);
    expect(isWarmableUrl("https://evil.example/", ORIGIN)).toBe(false);
    expect(isWarmableUrl("//evil.example/", ORIGIN)).toBe(false);
    expect(isWarmableUrl("/api/shares", ORIGIN)).toBe(false);
    expect(isWarmableUrl("/s/token", ORIGIN)).toBe(false);
    expect(isWarmableUrl("/_next/static/a.js", ORIGIN)).toBe(false);
    expect(isWarmableUrl(42, ORIGIN)).toBe(false);
    expect(isWarmableUrl("/" + "a".repeat(600), ORIGIN)).toBe(false);
  });

  it("marks only foreign-version vault caches as obsolete", () => {
    for (const name of CURRENT_CACHES) expect(isObsoleteCache(name)).toBe(false);
    expect(isObsoleteCache("vault-shell-v0")).toBe(true);
    expect(isObsoleteCache("other-app-cache")).toBe(false);
  });

  it("escapes the retry path in the offline page", () => {
    expect(escapeHtml(`<a href="x">'&`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;");
    const page = offlinePageHtml(`/docs"><script>alert(1)</script>`);
    expect(page).not.toContain("<script>");
    expect(page).toContain("You're offline");
    expect(offlinePageHtml("//evil.example")).toContain('href="/"');
    expect(offlinePageHtml("/")).not.toContain("Go to overview");
    expect(offlinePageHtml("/documents")).toContain("Go to overview");
  });
});
