// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createShareBundle } from "@/lib/sharing/bundle";
import { generateShareKey } from "@/lib/sharing/token";
import type { Envelope } from "@/lib/crypto/types";
import { PNG_BYTES, TOKEN, makeDocument } from "./fixtures";

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { ShareViewer } = await import("@/app/s/[token]/_components/share-viewer");

type AccessReply = Record<string, unknown>;

let container: HTMLDivElement;
let root: Root;
let replies: AccessReply[];
let accessBodies: Record<string, unknown>[];
let objects: Map<string, Uint8Array>;
const body = () => document.body.textContent ?? "";

async function flush(times = 6) {
  for (let i = 0; i < times; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

function setValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function buttonByText(text: string) {
  const el = [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
  if (!el) throw new Error(`missing button ${text}`);
  return el;
}

function click(el: Element) {
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

async function render() {
  await act(async () => root.render(<ShareViewer token={TOKEN} />));
  await flush();
}

async function sharedContent(options: { withFile?: boolean } = {}) {
  const shareKey = await generateShareKey();
  const created = await createShareBundle({
    documents: [makeDocument({ files: options.withFile ? [{ id: "f-front", name: "front.png", kind: "image", sizeKb: 1 }] : [] })],
    key: shareKey.key,
    fetchAttachment: async () => PNG_BYTES,
    now: new Date("2026-11-20T10:00:00.000Z"),
  });
  for (const object of created.objects) objects.set(`https://storage.example/${object.id}`, object.data);
  return {
    encoded: shareKey.encoded,
    ok: (overrides: AccessReply = {}): AccessReply => ({
      status: "ok",
      expiresAt: "2026-12-01T10:00:00.000Z",
      allowDownload: false,
      bundle: created.bundle as Envelope,
      files: created.objects.map((object) => ({ id: object.id, url: `https://storage.example/${object.id}` })),
      ...overrides,
    }),
  };
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  replies = [];
  accessBodies = [];
  objects = new Map();
  toast.success.mockReset();
  toast.error.mockReset();
  URL.createObjectURL = vi.fn(() => "blob:decrypted");
  URL.revokeObjectURL = vi.fn();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      if (input === "/api/shares/access") {
        accessBodies.push(JSON.parse(String(init?.body)));
        expect(init?.credentials).toBe("omit");
        expect(init?.referrerPolicy).toBe("no-referrer");
        const reply = replies.shift() ?? { status: "unavailable" };
        return new Response(JSON.stringify(reply), { status: reply.status === "ok" ? 200 : 400 });
      }
      const data = objects.get(input);
      return data ? new Response(new Uint8Array(data)) : new Response(null, { status: 404 });
    }),
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  document.body.innerHTML = "";
  window.location.hash = "";
  vi.unstubAllGlobals();
});

describe("ShareViewer", () => {
  it("explains an incomplete link without contacting the server", async () => {
    await render();
    expect(body()).toContain("This link is incomplete");
    expect(accessBodies).toEqual([]);
  });

  it("asks for a password, keeps the form on a wrong one, then opens the snapshot", async () => {
    const content = await sharedContent();
    window.location.hash = `#k=${content.encoded}`;
    replies.push({ status: "password_required" }, { status: "wrong_password" }, content.ok());
    await render();
    expect(body()).toContain("Enter the password");

    const field = document.getElementById("share-password") as HTMLInputElement;
    setValue(field, "nope nope");
    click(buttonByText("Open documents"));
    await flush();
    expect(body()).toContain("That password isn't right");
    expect(document.activeElement?.id).toBe("share-password");
    expect((document.getElementById("share-password") as HTMLInputElement).value).toBe("nope nope");

    setValue(document.getElementById("share-password") as HTMLInputElement, "open sesame");
    click(buttonByText("Open documents"));
    await flush();
    expect(accessBodies.map((entry) => entry.password)).toEqual([undefined, "nope nope", "open sesame"]);
    expect(body()).toContain("Aadhaar card");
    expect(body()).toContain("This is a copy from when the link was created");
    expect(body()).toContain("Download button off");
    expect(body()).not.toContain("1234 5678 9012");
    expect(body()).toContain("•••• 9012");
  });

  it.each([
    ["revoked", "Access was turned off"],
    ["expired", "This link has expired"],
    ["exhausted", "View limit reached"],
    ["not_found", "Link not found"],
    ["rate_limited", "Too many attempts"],
    ["unavailable", "Something went wrong"],
  ])("shows the %s state", async (status, title) => {
    const content = await sharedContent();
    window.location.hash = `#k=${content.encoded}`;
    replies.push({ status, retryAfter: 300 });
    await render();
    expect(body()).toContain(title);
  });

  it("reports a key that doesn't match the content", async () => {
    const content = await sharedContent();
    const other = await generateShareKey();
    window.location.hash = `#k=${other.encoded}`;
    replies.push(content.ok());
    await render();
    expect(body()).toContain("These documents can't be unlocked");
  });

  it("only downloads after the server confirms it, and stops when the link was revoked", async () => {
    const content = await sharedContent({ withFile: true });
    window.location.hash = `#k=${content.encoded}`;
    replies.push(content.ok({ allowDownload: true }));
    await render();
    expect(body()).toContain("Download button on");
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    replies.push({ status: "rate_limited", retryAfter: 60 });
    click(buttonByText("Download"));
    await flush();
    expect(anchorClick).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/Too many requests/));

    replies.push({ status: "downloaded" });
    click(buttonByText("Download"));
    await flush();
    expect(anchorClick).toHaveBeenCalledTimes(1);
    expect(accessBodies.at(-1)).toMatchObject({ intent: "download" });

    replies.push({ status: "revoked" });
    click(buttonByText("Download"));
    await flush();
    expect(anchorClick).toHaveBeenCalledTimes(1);
    expect(body()).toContain("Access was turned off");
    anchorClick.mockRestore();
  });

  it("lists the documents of a multi-document link without touching the key in the address", async () => {
    const shareKey = await generateShareKey();
    const created = await createShareBundle({
      documents: [makeDocument({ files: [], expiresOn: "2020-01-01" }), makeDocument({ id: "doc-two", title: "PAN card", files: [] })],
      key: shareKey.key,
      fetchAttachment: async () => PNG_BYTES,
    });
    window.location.hash = `#k=${shareKey.encoded}`;
    replies.push({ status: "ok", expiresAt: "2099-01-01T00:00:00.000Z", allowDownload: false, bundle: created.bundle as Envelope, files: [] });
    await render();
    const nav = document.querySelector('nav[aria-label="Documents in this link"]')!;
    expect([...nav.querySelectorAll("button")].map((el) => el.textContent)).toEqual(["Aadhaar card", "PAN card"]);
    click(nav.querySelectorAll("button")[1]);
    expect(window.location.hash).toBe(`#k=${shareKey.encoded}`);
    expect(document.querySelector("article header")?.textContent).toContain("Expired");
  });
});

