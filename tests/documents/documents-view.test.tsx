// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateVaultKey } from "@/lib/crypto/keys";
import { getDocumentType } from "@/lib/document-types";
import type { DocumentFile, DocumentTypeId, VaultDocument, Vehicle } from "@/lib/types";
import { createFakeEngine, createFakeServices, encryptedRow, USER_ID } from "../store/fake-engine";

const toastMock = vi.hoisted(() => {
  const base = vi.fn();
  return Object.assign(base, { success: vi.fn(), error: vi.fn(), loading: vi.fn() });
});
const routerMock = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }));
const removed = vi.hoisted(() => [] as string[]);
const uploads = vi.hoisted(() => ({ onUploaded: null as null | ((file: DocumentFile) => void) }));

vi.mock("sonner", () => ({ toast: toastMock }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/documents",
  useRouter: () => routerMock,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/vault/session-provider", () => ({
  useVaultSession: () => ({ status: "unlocked", userId: USER_ID, getVaultKey: () => null, lock: () => undefined, onLock: () => () => undefined }),
}));
vi.mock("@/components/files/use-attachment-actions", () => ({
  VaultLockedError: class extends Error {},
  useAttachmentActions: () => ({
    remove: async (file: DocumentFile) => {
      removed.push(file.id);
    },
    replace: async () => {
      throw new Error("not used");
    },
  }),
}));
vi.mock("@/components/files/use-upload-queue", () => ({
  useUploadQueue: ({ onUploaded }: { onUploaded: (file: DocumentFile) => void }) => {
    uploads.onUploaded = onUploaded;
    return { entries: [], busy: false, add: () => undefined, cancel: () => undefined, retry: () => undefined, dismiss: () => undefined };
  },
}));

const { VaultStoreProvider } = await import("@/lib/vault-store");
const { DocumentsView } = await import("@/components/documents/documents-view");
const { todayIso } = await import("@/lib/format");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function shiftDays(days: number) {
  const date = new Date(`${todayIso()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const file = (id: string, name: string): DocumentFile => ({ id, name, kind: "pdf", sizeKb: 80 });
const storedFile = (id: string, name: string): DocumentFile => ({
  ...file(id, name),
  sizeBytes: 81920,
  sha256: "a".repeat(64),
  wrappedKey: { v: 1, iv: "aaaaaaaaaaaaaaaa", ct: "bbbbbbbbbbbbbbbbbbbbbb" },
});

const doc = (id: string, extra: Partial<VaultDocument> = {}): VaultDocument => ({
  id,
  type: "passport",
  title: "Passport",
  holder: "Asha Rao",
  number: "K1234567",
  issuer: "Mumbai",
  values: {},
  customFields: [],
  files: [],
  updatedAt: "2026-11-01T10:00:00.000Z",
  ...extra,
});

const filled = (type: DocumentTypeId) => Object.fromEntries(getDocumentType(type).fields.map((field) => [field.key, field.options?.[0] ?? (field.type === "date" ? "1990-01-01" : "Sample")]));

const fixtures = () => [
  doc("d-pass", { values: filled("passport"), expiresOn: shiftDays(12), files: [file("f-pass", "passport.pdf")], tags: ["travel"] }),
  doc("d-pan", { type: "pan", values: filled("pan"), title: "PAN card", number: "ABCPE1234F", files: [storedFile("f-pan1", "front.pdf"), file("f-pan2", "back.pdf")] }),
  doc("d-policy", { type: "custom", title: "Star Health", customTypeLabel: "Insurance policy", number: "", tags: ["family"], files: [] }),
];

beforeEach(() => {
  toastMock.mockReset();
  toastMock.success.mockReset();
  toastMock.error.mockReset();
  routerMock.replace.mockReset();
  removed.length = 0;
  uploads.onUploaded = null;
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  window.HTMLElement.prototype.scrollIntoView ??= () => undefined;
  window.HTMLElement.prototype.hasPointerCapture ??= () => false;
  globalThis.IntersectionObserver ??= class {
    observe() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  document.body.innerHTML = "";
});

async function mount(props: { initialId?: string; startAdding?: boolean } = {}, docs = fixtures(), vehicles: Vehicle[] = []) {
  const key = await generateVaultKey();
  const rows = await Promise.all([
    ...docs.map((item) => encryptedRow(key, "documents", item)),
    ...vehicles.map((item) => encryptedRow(key, "vehicles", item)),
  ]);
  const local = createFakeEngine(rows);
  const services = createFakeServices();
  services.deleteAttachment = async (id) => {
    removed.push(id);
  };
  const deps = { userId: USER_ID, getVaultKey: () => key, createEngine: () => local, createServices: () => services };
  await act(async () => {
    root.render(
      <VaultStoreProvider deps={deps}>
        <DocumentsView {...props} />
      </VaultStoreProvider>
    );
  });
  await act(async () => {
    await vi.waitFor(() => expect(local.syncCalls).toBe(1));
  });
  return local;
}

function byText(scope: ParentNode, selector: string, text: string | RegExp) {
  const match = [...scope.querySelectorAll<HTMLElement>(selector)].find((el) => {
    const value = el.textContent?.trim() ?? "";
    return typeof text === "string" ? value === text : text.test(value);
  });
  if (!match) throw new Error(`No ${selector} with text ${String(text)}`);
  return match;
}

function byLabel(scope: ParentNode, label: string) {
  const match = scope.querySelector<HTMLElement>(`[aria-label="${label}"]`);
  if (!match) throw new Error(`No element labelled ${label}`);
  return match;
}

async function click(element: Element) {
  await act(async () => {
    (element as HTMLElement).click();
  });
}

async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function waitFor(check: () => boolean, timeoutMs = 3000) {
  const started = Date.now();
  while (!check()) {
    if (Date.now() - started > timeoutMs) throw new Error("Timed out waiting for condition");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  }
}

async function waitForDialog(text: string) {
  const find = () => [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find((el) => el.textContent?.includes(text));
  await waitFor(() => Boolean(find()));
  return find()!;
}

function openButton(title: string) {
  const match = [...container.querySelectorAll<HTMLElement>("[data-slot=document-open]")].find(
    (el) => el.querySelector("[data-slot=document-title]")?.textContent === title
  );
  if (!match) throw new Error(`No row titled ${title}`);
  return match;
}

function groupTitles(id: string) {
  const section = container.querySelector(`section[aria-labelledby="${id}"]`);
  return section ? [...section.querySelectorAll("[data-slot=document-title]")].map((el) => el.textContent) : [];
}

function rowTitles() {
  return [...container.querySelectorAll("[data-slot=document-title]")].map((el) => el.textContent);
}

describe("DocumentsView", () => {
  it("searches across number, tags and custom type, filters by smart chips and sorts", async () => {
    await mount();
    expect(rowTitles()).toEqual(["Passport", "PAN card", "Star Health"]);
    expect(groupTitles("group-attention")).toEqual(["Passport"]);
    expect(container.textContent).toContain("Insurance policy");

    const search = byLabel(container, "Search documents") as HTMLInputElement;
    await type(search, "#travel");
    expect(rowTitles()).toEqual(["Passport"]);
    await type(search, "abcpe1234f");
    expect(rowTitles()).toEqual(["PAN card"]);
    await type(search, "insurance");
    expect(rowTitles()).toEqual(["Star Health"]);
    await type(search, "nothing-here");
    expect(container.textContent).toContain("No results for");
    await click(byText(container, "button", "Clear filters"));
    expect(rowTitles()).toHaveLength(3);

    await click(byText(container, "button", /^Due soon\s*1$/));
    expect(rowTitles()).toEqual(["Passport"]);
    await click(byText(container, "button", /^Missing info/));
    expect(rowTitles()).toEqual(["Star Health"]);
    await click(byText(container, "button", /^All/));
    expect(container.querySelector('[aria-label="Sort by most urgent"]')).not.toBeNull();
    expect(container.querySelector('[aria-label="Filter by tag"]')).not.toBeNull();
  });

  it("opens a deep-linked document with masked number, expiry reminder, completeness and relations", async () => {
    await mount({ initialId: "d-pass" });
    const sheet = await waitForDialog("Passport");
    expect(sheet.textContent).toContain("Expires in 12 days");
    expect(sheet.textContent).not.toContain("K1234567");
    expect(sheet.querySelector('[aria-label="Copy Passport number"]')).not.toBeNull();
    expect(sheet.textContent).toContain("#travel");
    expect(sheet.textContent).toContain("Related");

    const star = byLabel(sheet, "Favorite");
    expect(star.getAttribute("aria-pressed")).toBe("false");
    await click(star);
    expect(star.getAttribute("aria-pressed")).toBe("true");
    expect(toastMock.success).toHaveBeenCalledWith("Passport added to favorites");
    expect(byText(container, "button", /^Favorites\s*1$/)).toBeTruthy();

    await click(byText(sheet, "button", "Close"));
    expect(routerMock.replace).toHaveBeenCalledWith("/documents", { scroll: false });
  });

  it("shows what is missing and reports unknown deep links", async () => {
    await mount({ initialId: "d-policy" });
    const sheet = await waitForDialog("Star Health");
    expect(sheet.textContent).toContain("Missing file");
    expect(sheet.textContent).toContain("Insurance policy");
    await act(async () => root.unmount());
    root = createRoot(container);
    await mount({ initialId: "d-gone" });
    expect(toastMock.error).toHaveBeenCalledWith("Document not found", expect.anything());
  });

  it("validates the number on edit, focuses the first invalid field and cleans up removed attachments", async () => {
    await mount({ initialId: "d-pan" });
    const sheet = await waitForDialog("PAN card");
    await click(byText(sheet, "button", "Edit"));
    const form = await waitForDialog("Edit PAN card");

    const number = form.querySelector<HTMLInputElement>("input[id$='-number']")!;
    expect(number.value).toBe("ABCPE1234F");
    expect(number.getAttribute("aria-required")).toBe("true");
    await type(number, "abcde1234");
    expect(number.value).toBe("ABCDE1234");
    await click(byText(form, "button", "Save changes"));
    expect(form.textContent).toContain("PAN is 10 characters");
    expect(number.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(number);

    await type(number, "abcpe 1234f");
    await click(byLabel(form, "Move back.pdf earlier"));
    await click(byLabel(form, "Remove front.pdf"));
    expect(removed).toEqual([]);
    await click(byText(form, "button", "Save changes"));

    expect(toastMock.success).toHaveBeenCalledWith("PAN card saved");
    await waitFor(() => removed.length > 0);
    expect(removed).toEqual(["f-pan1"]);
  });

  it("blocks invalid custom fields and tags, then saves a custom type label with tags", async () => {
    await mount({ initialId: "d-policy" });
    const sheet = await waitForDialog("Star Health");
    await click(byText(sheet, "button", "Edit"));
    const form = await waitForDialog("Edit Star Health");

    const label = form.querySelector<HTMLInputElement>("input[id$='-custom-type']")!;
    expect(label.value).toBe("Insurance policy");
    await type(label, "Health insurance");

    await click(byText(form, "button", /^More details/));
    const tags = form.querySelector<HTMLInputElement>("input[id$='-tags']")!;
    await type(tags, "family");
    await act(async () => {
      tags.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(form.textContent).toContain("That tag is already added");
    await type(tags, "Medical Claims");
    await act(async () => {
      tags.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(form.textContent).toContain("#medical-claims");

    await click(byText(form, "button", "Add field"));
    const value = byLabel(form, "Custom field 1 value") as HTMLInputElement;
    await type(value, "Ravi");
    await click(byText(form, "button", "Save changes"));
    expect(form.textContent).toContain("Field 1: Add a label for this field");
    expect(document.activeElement).toBe(byLabel(form, "Custom field 1 name"));

    await type(byLabel(form, "Custom field 1 name") as HTMLInputElement, "Agent");
    await click(byText(form, "button", "Save changes"));
    expect(toastMock.success).toHaveBeenCalledWith("Star Health saved");

    const detail = await waitForDialog("Health insurance");
    expect(detail.textContent).toContain("#medical-claims");
    expect(detail.textContent).toContain("Additional details1");
    expect(byText(detail, "button", "Add file")).toBeTruthy();
  });

  it("asks before discarding files uploaded into a form that is closed without saving", async () => {
    await mount({ startAdding: true });
    const form = await waitForDialog("Add document");
    expect(uploads.onUploaded).not.toBeNull();
    await act(async () => uploads.onUploaded!(file("f-new", "scan.pdf")));
    expect(form.textContent).toContain("scan.pdf");

    await click(byText(form, "button", "Cancel"));
    let confirm = document.querySelector<HTMLElement>('[role="alertdialog"]')!;
    expect(confirm.textContent).toContain("Files you uploaded here will be deleted from your vault.");
    await click(byText(confirm, "button", "Keep editing"));
    expect(removed).toEqual([]);
    expect(form.textContent).toContain("scan.pdf");

    await click(byText(form, "button", "Cancel"));
    confirm = document.querySelector<HTMLElement>('[role="alertdialog"]')!;
    await click(byText(confirm, "button", "Discard changes"));
    await waitFor(() => removed.length > 0);
    expect(removed).toEqual(["f-new"]);
    expect(toastMock).toHaveBeenCalledWith("Discarded 1 unsaved file");
    expect(routerMock.replace).toHaveBeenCalledWith("/documents", { scroll: false });
  });

  it("names a new document from its file and keeps a cleared holder cleared on edit", async () => {
    await mount({ initialId: "d-policy" });
    const sheet = await waitForDialog("Star Health");
    await click(byText(sheet, "button", "Edit"));
    const form = await waitForDialog("Edit Star Health");
    await click(byText(form, "button", /^More details/));
    await type(form.querySelector<HTMLInputElement>("input[id$='-holder']")!, "");
    await click(byText(form, "button", "Save changes"));
    expect(toastMock.success).toHaveBeenCalledWith("Star Health saved");
    expect(container.textContent).toContain("Insurance policy");
    await act(async () => root.unmount());
    root = createRoot(container);

    await mount({ startAdding: true });
    const add = await waitForDialog("Add document");
    await act(async () => uploads.onUploaded!(file("f-new", "rent_agreement.pdf")));
    expect(add.querySelector<HTMLInputElement>("input[id$='-title']")!.value).toBe("Rent agreement");
    expect(add.textContent).toContain("From gallery");
  });

  it("adds several documents to a set, links one, and keeps incomplete ones in their category", async () => {
    await mount({ startAdding: true });
    const blank = await waitForDialog("Add document");
    await click(blank.querySelector("[id$='-type']")!);
    await act(async () => {
      blank.querySelector("[id$='-type']")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    const option = [...document.querySelectorAll<HTMLElement>("[role=option]")].find((el) => el.textContent?.includes("Marksheet"))!;
    await act(async () => {
      option.focus();
      option.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    const input = (name: string) => document.querySelector<HTMLInputElement>(`[role=dialog] input[id$='-${name}']`)!;
    await type(input("title"), "Semester 1");
    await type(input("number"), "R-1");
    await click(byText(document, "[role=dialog] button", /^More details/));
    await type(input("set"), "B.Tech");
    await click(byText(document, "button", "Link documents"));
    await click([...document.querySelectorAll('[role="checkbox"]')].find((el) => el.textContent?.startsWith("PAN card"))!);
    await click(byText(document, "button", "Save and add another"));
    expect(toastMock.success).toHaveBeenCalledWith("Semester 1 added", expect.anything());

    expect([input("title").value, input("number").value, input("set").value]).toEqual(["Semester 2", "", "B.Tech"]);
    await click(byText(document, "button", "Add document"));
    await waitFor(() => !document.querySelector('[role="dialog"][data-state="open"]'));

    expect(groupTitles("group-attention")).toEqual(["Passport"]);
    expect(container.textContent).toContain("2 documents in this set · 2 missing info");
    await click(byLabel(container, "Open set B.Tech, 2 documents"));

    await click(openButton("Semester 1"));
    const sheet = await waitForDialog("Related");
    expect(sheet.textContent).toContain("PAN card");
    await click(byText(sheet, "button", "Edit"));
    await waitForDialog("Edit Semester 1");
    await click(byLabel(document, "Unlink PAN card"));
    await click(byText(document, "button", "Save changes"));
    const after = await waitForDialog("No related items");
    expect(after.textContent).toContain("Semester 1");
  });

  it("opens the detail sheet from anywhere on a row and never shows the number in the list", async () => {
    await mount();
    expect(container.textContent).not.toContain("ABCPE1234F");
    expect(container.querySelector("[data-slot=accordion-trigger]")).toBeNull();
    expect(openButton("PAN card").getAttribute("aria-haspopup")).toBe("dialog");
    await click(openButton("PAN card"));
    const sheet = await waitForDialog("PAN card");
    expect(sheet.querySelector('[aria-label^="Copy PAN"]')).not.toBeNull();
  });

  it("shows a short expiry label on small screens and the full label for screen readers", async () => {
    await mount();
    const expiry = openButton("Passport").querySelector("[data-slot=document-expiry]")!;
    expect(expiry.textContent).toContain("12d left");
    expect(expiry.textContent).toContain("Expires in 12 days");
  });

  it("deletes several documents at once and can undo it", async () => {
    await mount();
    await click(byLabel(container, "Select documents"));
    await click(byLabel(container, "Select Passport"));
    await click(byLabel(container, "Select Star Health"));
    await click(byLabel(container, "Delete selected documents"));
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(rowTitles()).toEqual(["PAN card"]);
    const options = toastMock.success.mock.calls.at(-1)![1] as { action: { onClick: () => void } };
    await act(async () => options.action.onClick());
    expect(rowTitles()).toHaveLength(3);
  });

  it("restores files and links when linked documents are deleted together and undone", async () => {
    const [passport, pan, policy] = fixtures();
    await mount({}, [pan, { ...passport, links: [{ collection: "documents", id: "d-pan" }] }, policy]);
    await click(byLabel(container, "Select documents"));
    await click(byLabel(container, "Select PAN card"));
    await click(byLabel(container, "Select Passport"));
    await click(byLabel(container, "Delete selected documents"));
    const options = toastMock.success.mock.calls.at(-1)![1] as { action: { onClick: () => void } };
    await act(async () => options.action.onClick());
    await click(openButton("Passport"));
    const sheet = await waitForDialog("Related");
    expect(sheet.textContent).toContain("PAN card");
    expect(sheet.textContent).toContain("passport.pdf");
    expect(removed).toEqual([]);
  });

  it("lists vehicle renewals under the urgency filters and shows each vehicle paper once", async () => {
    const paper = (id: string, kind: string, title: string) => ({ id, kind, title, addedOn: "2026-01-01", file: file(`f-${id}`, `${id}.pdf`) });
    const car = {
      id: "v1",
      type: "car",
      make: "Hyundai",
      model: "Creta",
      registrationNumber: "MH04AB1234",
      fuel: "Petrol",
      specs: {},
      registration: {},
      ownership: {},
      insurance: { provider: "Acko", validTill: shiftDays(-2) },
      puc: { validTill: shiftDays(8) },
      service: {},
      documents: [paper("p-ins", "insurance", "Policy copy"), paper("p-other", "other", "Loan letter")],
      customFields: [],
      updatedAt: "2026-11-01T10:00:00.000Z",
    } as unknown as Vehicle;
    await mount({}, fixtures(), [car]);
    expect(container.querySelectorAll("[data-slot=vehicle-alert]")).toHaveLength(2);
    expect(container.textContent).toContain("Loan letter");
    expect(container.textContent).not.toContain("Policy copy");

    await click(byText(container, "button", /^Expired\s*1$/));
    expect(rowTitles()).toEqual([]);
    expect(byText(container, "[data-slot=vehicle-alert]", /insurance/)).toBeTruthy();
    expect(container.textContent).not.toContain("Nothing has expired");
    await click(byText(container, "button", /^Due soon\s*2$/));
    expect(rowTitles()).toEqual(["Passport"]);
    expect(byText(container, "[data-slot=vehicle-alert]", /PUC/)).toBeTruthy();
  });

  it("says when only vehicle papers match a search", async () => {
    const car = {
      id: "v1",
      type: "car",
      make: "Hyundai",
      model: "Creta",
      registrationNumber: "MH04AB1234",
      fuel: "Petrol",
      specs: {},
      registration: {},
      ownership: {},
      insurance: {},
      service: {},
      documents: [{ id: "p", kind: "other", title: "Loan letter", addedOn: "2026-01-01", file: file("f-p", "loan.pdf") }],
      customFields: [],
      updatedAt: "2026-11-01T10:00:00.000Z",
    } as unknown as Vehicle;
    await mount({}, fixtures(), [car]);
    await type(container.querySelector<HTMLInputElement>('input[aria-label="Search documents"]')!, "loan");
    expect(container.textContent).toContain("No documents match · 1 vehicle paper matches");
    expect(container.textContent).not.toContain("0 documents");
  });

  it("opens the form on the missing detail picked from the detail sheet", async () => {
    await mount({ initialId: "d-policy" });
    const sheet = await waitForDialog("Star Health");
    await click(byLabel(sheet, "Add file"));
    await waitForDialog("Edit Star Health");
    await waitFor(() => Boolean(document.activeElement?.closest("[data-slot=document-files]")));
  });
});

