import { buildCsp, type CspOptions } from "./csp";

export type HeaderEntry = { key: string; value: string };
export type HeaderRule = { source: string; headers: HeaderEntry[] };

export const PERMISSIONS_POLICY = [
  "accelerometer=()",
  "autoplay=()",
  "bluetooth=()",
  "browsing-topics=()",
  "camera=(self)",
  "display-capture=()",
  "geolocation=()",
  "gyroscope=()",
  "hid=()",
  "magnetometer=()",
  "microphone=()",
  "midi=()",
  "payment=()",
  "publickey-credentials-create=(self)",
  "publickey-credentials-get=(self)",
  "serial=()",
  "usb=()",
  "xr-spatial-tracking=()",
  "clipboard-read=(self)",
  "clipboard-write=(self)",
].join(", ");

export const HSTS = "max-age=63072000; includeSubDomains; preload";
export const NO_STORE = "no-store, max-age=0";

export function baseSecurityHeaders({ supabaseUrl, isDev = false }: CspOptions = {}): HeaderEntry[] {
  const headers: HeaderEntry[] = [
    { key: "Content-Security-Policy", value: buildCsp({ supabaseUrl, isDev }) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
    { key: "Origin-Agent-Cluster", value: "?1" },
    { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
    { key: "X-DNS-Prefetch-Control", value: "off" },
  ];
  if (!isDev) headers.push({ key: "Strict-Transport-Security", value: HSTS });
  return headers;
}

type BuildStamp = { VAULT_BUILD_ID: string; VAULT_MIN_NATIVE_API: string };

export function buildHeaders(build?: BuildStamp): HeaderEntry[] {
  if (!build) return [];
  return [
    { key: "X-Vault-Build", value: build.VAULT_BUILD_ID },
    { key: "X-Vault-Min-Native", value: build.VAULT_MIN_NATIVE_API },
  ];
}

export function securityHeaderRules({ build, ...options }: CspOptions & { build?: BuildStamp } = {}): HeaderRule[] {
  return [
    { source: "/:path*", headers: [...baseSecurityHeaders(options), ...buildHeaders(build)] },
    {
      source: "/s/:path*",
      headers: [
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Cache-Control", value: NO_STORE },
        { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
      ],
    },
    { source: "/ocr/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    { source: "/pdfjs/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
    {
      source: "/api/:path*",
      headers: [
        { key: "Cache-Control", value: NO_STORE },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ],
    },
  ];
}
