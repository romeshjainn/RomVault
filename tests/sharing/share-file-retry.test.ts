import { describe, expect, it, vi } from "vitest";
import { fetchShareFile } from "@/lib/sharing/recipient";
import type { SharedFile } from "@/lib/sharing/bundle";

describe("fetchShareFile", () => {
  it("re-fetches the same signed URL once before failing", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 500 }));
    await expect(fetchShareFile({} as CryptoKey, { id: "f" } as SharedFile, "https://x.test/f", fetchImpl)).rejects.toThrow();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
