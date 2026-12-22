// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uploadAttachment } from "@/lib/files/attachments";
import type { DocumentFile, Vehicle, VaultDocument } from "@/lib/types";
import { documentFileFromAttachment } from "@/components/files/attachment-ref";
import { DocumentPreview } from "@/components/documents/document-preview";
import { VehicleDocuments } from "@/components/vehicles/vehicle-documents";
import {
  bytesWith,
  createFakeBackend,
  createFakeTransport,
  makeFile,
  PDF_HEADER,
  pngFile,
  testVaultKey,
  USER_ID,
  type FakeBackend,
  type FakeTransport,
} from "../files/fixtures";
import { buttonByLabel, click, flush, holder, setInputFiles, toastCalls, waitUntil } from "./harness";

const vault = vi.hoisted(() => ({
  documents: [] as VaultDocument[],
  vehicles: [] as Vehicle[],
  save: vi.fn(),
}));

vi.mock("@/lib/vault-store", () => ({
  useVault: () => ({
    documents: vault.documents,
    vehicles: vault.vehicles,
    bankAccounts: [],
    debitCards: [],
    creditCards: [],
    credentials: [],
    contacts: [],
    notes: [],
    shares: [],
    actions: { save: vault.save, link: () => 0, unlink: () => () => undefined },
  }),
  useVaultSync: () => ({ phase: "ready" }),
}));

vi.mock("@/lib/use-media-query", () => ({ useIsDesktop: () => true, useMediaQuery: () => true }));

vi.mock("@/components/files/use-files-context", async () => {
  const { holder: h } = await import("./harness");
  return { useFilesContext: () => h.context };
});

vi.mock("@/lib/files/transport", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/files/transport")>();
  const { holder: h } = await import("./harness");
  return {
    ...original,
    defaultTransport: {
      put: (...args: Parameters<typeof original.defaultTransport.put>) => h.transport!.put(...args),
      get: (...args: Parameters<typeof original.defaultTransport.get>) => h.transport!.get(...args),
    },
  };
});

vi.mock("@/components/files/pdf-pages", () => ({ PdfPages: ({ name }: { name: string }) => <div data-pdf={name} /> }));

vi.mock("sonner", async () => {
  const { toastMock } = await import("./harness");
  return { toast: toastMock };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let backend: FakeBackend;
let transport: FakeTransport;
let vaultKey: CryptoKey;
let container: HTMLDivElement;
let root: Root;
const revoked: string[] = [];

beforeEach(async () => {
  backend = createFakeBackend();
  transport = createFakeTransport(backend);
  vaultKey = await testVaultKey();
  holder.transport = transport;
  holder.context = { userId: USER_ID, vaultKey, supabase: backend.supabase };
  toastCalls.length = 0;
  vault.documents = [];
  vault.vehicles = [];
  vault.save.mockReset();
  revoked.length = 0;
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:test/${++n}`);
  URL.revokeObjectURL = vi.fn((url: string) => void revoked.push(url));
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
});

async function stored(file: File): Promise<DocumentFile> {
  const ref = await uploadAttachment({ file, userId: USER_ID, vaultKey, supabase: backend.supabase, transport });
  return documentFileFromAttachment(ref);
}

function docWith(files: DocumentFile[]): VaultDocument {
  return {
    id: "doc-1",
    type: "passport",
    title: "Passport",
    holder: "Me",
    number: "X1234567",
    issuer: "",
    values: {},
    customFields: [],
    files,
    updatedAt: "2026-01-01",
  };
}

function renderPreview(doc: VaultDocument) {
  vault.documents = [doc];
  act(() => root.render(<DocumentPreview files={doc.files} empty={<p>No files</p>} />));
}

async function confirmDialog() {
  await waitUntil(() => document.querySelector('[role="alertdialog"]') !== null);
  const dialog = document.querySelector<HTMLElement>('[role="alertdialog"]')!;
  click(buttonByLabel(dialog, /^Delete/));
}

describe("DocumentPreview", () => {
  it("decrypts and previews PDFs page by page and images in an img", async () => {
    const pdf = await stored(makeFile(bytesWith(PDF_HEADER, 4000), "passport.pdf", "application/pdf"));
    const png = await stored(pngFile(3000, "photo.png"));
    renderPreview(docWith([pdf, png]));

    expect(container.querySelector('[role="status"]')).not.toBeNull();
    await waitUntil(() => container.querySelector("[data-pdf]") !== null);
    expect(container.querySelector("[data-pdf]")!.getAttribute("data-pdf")).toBe("passport.pdf");
    expect(container.querySelector("iframe")).toBeNull();
    click(buttonByLabel(container, "Open passport.pdf full screen"));
    await waitUntil(() => document.querySelector('[role="dialog"]') !== null);
    const viewer = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(viewer.textContent).toContain("1 of 2");
    click(buttonByLabel(viewer, "Zoom in"));
    expect(buttonByLabel(viewer, "Zoom out").disabled).toBe(false);
    act(() => void viewer.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
    expect(viewer.textContent).toContain("photo.png");
    expect(buttonByLabel(viewer, "Zoom out").disabled).toBe(true);
    click(buttonByLabel(viewer, "Close preview"));
    await waitUntil(() => document.querySelector('[role="dialog"]') === null);

    click(buttonByLabel(container, "Preview photo.png"));
    await waitUntil(() => container.querySelector("img") !== null);
    expect(container.querySelector("img")!.getAttribute("alt")).toBe("photo.png");
    expect(revoked.length).toBeGreaterThan(0);
  });

  it("downloads the decrypted file with its original name", async () => {
    const pdf = await stored(makeFile(bytesWith(PDF_HEADER, 4000), "passport.pdf", "application/pdf"));
    renderPreview(docWith([pdf]));
    const clicked: { href: string; download: string }[] = [];
    const spy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ href: this.href, download: this.download });
    });
    await waitUntil(() => !buttonByLabel(container, /passport\.pdf|Downloading|Verifying|Decrypting|Preparing/).disabled);
    click(buttonByLabel(container, "Download passport.pdf"));
    expect(clicked).toEqual([{ href: expect.stringMatching(/^blob:test\//), download: "passport.pdf" }]);
    await waitUntil(() => toastCalls.some(({ kind, message }) => kind === "success" && message === "Saved passport.pdf"));
    spy.mockRestore();
  });

  it("shows a failure state with retry when the file cannot be loaded", async () => {
    const pdf = await stored(makeFile(bytesWith(PDF_HEADER, 4000), "passport.pdf", "application/pdf"));
    transport.tamper = (bytes) => {
      bytes[30] ^= 1;
      return bytes;
    };
    renderPreview(docWith([pdf]));
    await waitUntil(() => container.textContent!.includes("Couldn't open file"));
    expect(container.textContent).toContain("This file failed its integrity check.");
    expect(container.querySelector("iframe")).toBeNull();

    const missing = { ...pdf, id: "9a1b2c3d-1111-4222-8333-944455556666" };
    act(() => root.render(<DocumentPreview files={[missing]} empty={null} />));
    await waitUntil(() => container.textContent!.includes("no longer available"));

    transport.tamper = undefined;
    act(() => root.render(<DocumentPreview files={[pdf]} empty={null} />));
    await waitUntil(() => container.querySelector("[data-pdf]") !== null);
  });

  it("marks files without an attachment reference as unavailable", () => {
    renderPreview(docWith([{ id: "legacy", name: "old.pdf", kind: "pdf", sizeKb: 10 }]));
    expect(container.textContent).toContain("File unavailable");
    expect(() => buttonByLabel(container, "Download old.pdf")).toThrow();
  });

  it("deletes a file after confirmation and updates the document", async () => {
    const pdf = await stored(makeFile(bytesWith(PDF_HEADER, 4000), "passport.pdf", "application/pdf"));
    const png = await stored(pngFile(3000, "photo.png"));
    renderPreview(docWith([pdf, png]));
    await flush();

    click(buttonByLabel(container, "Delete passport.pdf"));
    await confirmDialog();
    await waitUntil(() => vault.save.mock.calls.length === 1);
    const [collection, saved] = vault.save.mock.calls[0] as [string, VaultDocument];
    expect(collection).toBe("documents");
    expect(saved.files.map((file) => file.id)).toEqual([png.id]);
    expect(backend.rows.get(pdf.id)?.deleted).toBe(true);
    expect(backend.objects.has(`${USER_ID}/${pdf.id}`)).toBe(false);
    expect(toastCalls).toContainEqual({ kind: "success", message: "passport.pdf deleted" });
  });

  it("keeps the file when the server delete fails", async () => {
    const pdf = await stored(makeFile(bytesWith(PDF_HEADER, 4000), "passport.pdf", "application/pdf"));
    backend.updateFailures.push({ error: { message: "denied", code: "42501" }, status: 403 });
    renderPreview(docWith([pdf]));
    click(buttonByLabel(container, "Delete passport.pdf"));
    await confirmDialog();
    await waitUntil(() => toastCalls.some((call) => call.kind === "error"));
    expect(vault.save).not.toHaveBeenCalled();
    expect(backend.rows.get(pdf.id)?.deleted).toBe(false);
  });

  it("replaces a file: uploads the new one, deletes the old one and saves the reference", async () => {
    const pdf = await stored(makeFile(bytesWith(PDF_HEADER, 4000), "passport.pdf", "application/pdf"));
    renderPreview(docWith([pdf]));
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    setInputFiles(input, [pngFile(5000, "new-scan.png")]);
    await waitUntil(() => vault.save.mock.calls.length === 1);
    const saved = vault.save.mock.calls[0][1] as VaultDocument;
    expect(saved.files).toHaveLength(1);
    const next = saved.files[0];
    expect(next.id).not.toBe(pdf.id);
    expect(next).toMatchObject({ name: "new-scan.png", kind: "image", mime: "image/png" });
    expect(backend.rows.get(next.id)?.item_id).toBe("doc-1");
    expect(backend.rows.get(pdf.id)?.deleted).toBe(true);
    expect(toastCalls).toContainEqual({ kind: "success", message: "passport.pdf replaced" });
  });

  it("can't cancel a replace once it is saving, and always saves the finished replacement", async () => {
    const pdf = await stored(makeFile(bytesWith(PDF_HEADER, 4000), "passport.pdf", "application/pdf"));
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const from = backend.supabase.from.bind(backend.supabase);
    (backend.supabase as { from: unknown }).from = (name: string) => {
      const table = from(name as "attachments");
      if (name !== "attachments") return table;
      return Object.assign(Object.create(table), {
        insert: async (row: Parameters<typeof table.insert>[0]) => {
          await gate;
          return table.insert(row);
        },
      });
    };
    renderPreview(docWith([pdf]));
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    setInputFiles(input, [pngFile(5000, "new-scan.png")]);
    await waitUntil(() => buttonByLabel(container, "Cancel replacing passport.pdf").disabled);
    click(buttonByLabel(container, "Cancel replacing passport.pdf"));
    release();
    await waitUntil(() => vault.save.mock.calls.length === 1);
    const saved = vault.save.mock.calls[0][1] as VaultDocument;
    expect(saved.files[0].id).not.toBe(pdf.id);
    expect(backend.rows.get(saved.files[0].id)?.deleted).toBe(false);
    expect(backend.rows.get(pdf.id)?.deleted).toBe(true);
    expect(toastCalls).not.toContainEqual({ kind: "default", message: "Replace cancelled" });
  });
});

function vehicleWith(files: DocumentFile[]): Vehicle {
  return {
    id: "veh-1",
    type: "car",
    tone: "blue",
    nickname: "Car",
    make: "Make",
    model: "Model",
    variant: "",
    fuel: "Petrol",
    colour: "White",
    registrationNumber: "KA01AB1234",
    specs: {},
    registration: { rto: "", registeredOn: "", validTill: "", chassisNumber: "", engineNumber: "", vehicleClass: "" },
    insurance: { provider: "", policyNumber: "", plan: "", idv: "", premium: "", ncb: "", validTill: "" },
    service: { lastServiceOn: "", nextServiceOn: "", workshop: "" },
    customFields: [],
    documents: files.map((file, index) => ({ id: `vd-${index}`, kind: "rc", title: `Doc ${index}`, file, addedOn: "2026-01-01" })),
  } as unknown as Vehicle;
}

describe("VehicleDocuments", () => {
  it("uploads attached documents and saves them on the vehicle", async () => {
    const vehicle = vehicleWith([]);
    vault.vehicles = [vehicle];
    act(() => root.render(<VehicleDocuments vehicle={vehicle} />));
    const inputs = container.querySelectorAll<HTMLInputElement>('input[type="file"]');
    const input = inputs[inputs.length - 1];
    setInputFiles(input, [makeFile(bytesWith(PDF_HEADER, 2000), "insurance.pdf", "application/pdf")]);
    expect(container.textContent).toContain("insurance.pdf");
    await waitUntil(() => vault.save.mock.calls.length === 1);
    const saved = vault.save.mock.calls[0][1] as Vehicle;
    expect(saved.documents[0]).toMatchObject({ title: "insurance", kind: "insurance" });
    expect(backend.rows.get(saved.documents[0].file.id)?.item_id).toBe("veh-1");
    expect(toastCalls).toContainEqual({ kind: "success", message: "insurance added" });
  });

  it("opens the preview sheet, then deletes the document and its attachment after confirmation", async () => {
    const pdf = await stored(makeFile(bytesWith(PDF_HEADER, 4000), "rc.pdf", "application/pdf"));
    const vehicle = vehicleWith([pdf]);
    vault.vehicles = [vehicle];
    act(() => root.render(<VehicleDocuments vehicle={vehicle} />));
    click(buttonByLabel(container, /Doc 0/));
    await waitUntil(() => document.querySelector("[data-pdf]") !== null);
    click(buttonByLabel(document.body, "Delete Doc 0"));
    await confirmDialog();
    await waitUntil(() => vault.save.mock.calls.length === 1);
    expect((vault.save.mock.calls[0][1] as Vehicle).documents).toEqual([]);
    expect(backend.rows.get(pdf.id)?.deleted).toBe(true);
  });
});
