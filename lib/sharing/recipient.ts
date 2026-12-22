import { decryptShareFile, type SharedFile } from "./bundle";
import { shareAccessResponseSchema, type ShareAccessResponse } from "./schemas";

export type ShareAccessOutcome = ShareAccessResponse | { status: "network_error" };

export async function requestShareAccess(
  token: string,
  options: { password?: string; intent?: "view" | "download" } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<ShareAccessOutcome> {
  let response: Response;
  try {
    response = await fetchImpl("/api/shares/access", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token,
        intent: options.intent ?? "view",
        ...(options.password ? { password: options.password } : {}),
      }),
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
  } catch {
    return { status: "network_error" };
  }
  const data: unknown = await response.json().catch(() => null);
  const parsed = shareAccessResponseSchema.safeParse(data);
  if (!parsed.success) return { status: "unavailable" };
  return parsed.data;
}

export type DecryptedShareFile = SharedFile & { blob: Blob };

export async function fetchShareFile(
  key: CryptoKey,
  file: SharedFile,
  url: string,
  fetchImpl: typeof fetch = fetch,
): Promise<DecryptedShareFile> {
  const load = async () => {
    const response = await fetchImpl(url, { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
    if (!response.ok) throw new Error("Shared file download failed.");
    return new Uint8Array(await response.arrayBuffer());
  };
  const encrypted = await load().catch(load);
  const plain = await decryptShareFile(key, file.id, encrypted);
  return { ...file, blob: new Blob([plain], { type: file.mime }) };
}
