// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uploadAttachment } from "@/lib/files/attachments";
import { todayIso } from "@/lib/format";
import type { DocumentFile, Vehicle } from "@/lib/types";
import { documentFileFromAttachment } from "@/components/files/attachment-ref";
import { VehicleDocuments } from "@/components/vehicles/vehicle-documents";
import { bytesWith, createFakeBackend, createFakeTransport, makeFile, PDF_HEADER, testVaultKey, USER_ID, type FakeBackend } from "../files/fixtures";
import { buttonByLabel, click, holder, setInputFiles, toastCalls, waitUntil } from "../files-ui/harness";

const vault = vi.hoisted(() => ({ vehicles: [] as Vehicle[], save: vi.fn() }));

vi.mock("@/lib/vault-store", () => ({
  useVault: () => ({
    documents: [],
    shares: [],
    vehicles: vault.vehicles,
    bankAccounts: [],
    debitCards: [],
    creditCards: [],
    credentials: [],
    contacts: [],
    notes: [],
    actions: { save: vault.save, link: () => 0, unlink: () => () => undefined },
  }),
  useVaultSync: () => ({ phase: "ready" }),
}));

vi.mock("@/lib/use-media-query", () => ({ useIsDesktop: () => true, useMediaQuery: () => true }));

vi.mock("@/components/files/use-files-context", async () => {
  const { holder: h } = await import("../files-ui/harness");
  return { useFilesContext: () => h.context };
});

vi.mock("@/lib/files/transport", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/files/transport")>();
  const { holder: h } = await import("../files-ui/harness");
  return {
    ...original,
    defaultTransport: {
      put: (...args: Parameters<typeof original.defaultTransport.put>) => h.transport!.put(...args),
      get: (...args: Parameters<typeof original.defaultTransport.get>) => h.transport!.get(...args),
    },
  };
});

vi.mock("sonner", async () => {
  const { toastMock } = await import("../files-ui/harness");
  return { toast: toastMock };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let backend: FakeBackend;
let vaultKey: CryptoKey;
let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  backend = createFakeBackend();
  holder.transport = createFakeTransport(backend);
  vaultKey = await testVaultKey();
  holder.context = { userId: USER_ID, vaultKey, supabase: backend.supabase };
  toastCalls.length = 0;
  vault.save.mockReset();
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:test/${++n}`);
  URL.revokeObjectURL = vi.fn();
  window.HTMLElement.prototype.scrollIntoView ??= () => undefined;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
});

const insuranceTill = (() => {
  const date = new Date(`${todayIso()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 20);
  return date.toISOString().slice(0, 10);
})();

function vehicle(overrides: Partial<Vehicle> = {}): Vehicle {
  return {
    id: "veh-1",
    type: "car",
    tone: "blue",
    nickname: "Family car",
    make: "Hyundai",
    model: "Creta",
    variant: "",
    fuel: "Petrol",
    colour: "",
    registrationNumber: "MH 12 AB 1234",
    specs: {},
    registration: { rto: "", registeredOn: "", validTill: "", chassisNumber: "", engineNumber: "", vehicleClass: "LMV" },
    ownership: { owner: "", serial: "", purchasedOn: "", dealer: "" },
    insurance: { provider: "", policyNumber: "", plan: "", idv: "", premium: "", ncb: "", validTill: insuranceTill },
    puc: { certificateNumber: "", centre: "", validTill: "" },
    service: { lastServiceOn: "", nextServiceOn: "", workshop: "" },
    customFields: [],
    documents: [],
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function show(v: Vehicle) {
  vault.vehicles = [v];
  act(() => root.render(<VehicleDocuments vehicle={v} />));
}

async function stored(name: string): Promise<DocumentFile> {
  const file = makeFile(bytesWith(PDF_HEADER, 3000), name, "application/pdf");
  const ref = await uploadAttachment({ file, userId: USER_ID, vaultKey, supabase: backend.supabase, transport: holder.transport! });
  return documentFileFromAttachment(ref);
}

const pdf = (name: string) => makeFile(bytesWith(PDF_HEADER, 2000), name, "application/pdf");

describe("VehicleDocuments slots", () => {
  it("shows an empty slot per vehicle paper with its renewal status", () => {
    show(vehicle());
    for (const label of ["Registration certificate", "Insurance policy", "PUC certificate", "Purchase invoice", "Service record"]) {
      expect(container.querySelector(`input[aria-label="Attach ${label.toLowerCase()}"]`)).not.toBeNull();
    }
    expect(container.textContent).toContain("20 days left · no file yet");
    expect(buttonByLabel(container, "Link from Documents")).toBeTruthy();
  });

  it("hides the PUC slot for electric vehicles", () => {
    show(vehicle({ fuel: "Electric", puc: undefined }));
    expect(container.querySelector('input[aria-label="Attach puc certificate"]')).toBeNull();
  });

  it("files an upload from a slot under that document type", async () => {
    show(vehicle());
    setInputFiles(container.querySelector<HTMLInputElement>('input[aria-label="Attach insurance policy"]')!, [pdf("scan0001.pdf")]);
    await waitUntil(() => vault.save.mock.calls.length === 1);
    const saved = vault.save.mock.calls[0][1] as Vehicle;
    expect(saved.documents[0]).toMatchObject({ kind: "insurance", title: "Insurance policy" });
    expect(toastCalls).toContainEqual({ kind: "success", message: "Insurance policy added" });
  });

  it("keeps the right type when files with the same name go to different slots", async () => {
    show(vehicle());
    act(() => {
      setInputFiles(container.querySelector<HTMLInputElement>('input[aria-label="Attach insurance policy"]')!, [pdf("scan.pdf")]);
      setInputFiles(container.querySelector<HTMLInputElement>('input[aria-label="Attach puc certificate"]')!, [pdf("scan.pdf")]);
    });
    const cancel = buttonByLabel(container, /^Cancel/);
    click(cancel);
    await waitUntil(() => vault.save.mock.calls.length === 1);
    expect((vault.save.mock.calls[0][1] as Vehicle).documents[0].kind).toBe("puc");
  });

  it("guesses the type of a generic upload from its name", async () => {
    show(vehicle());
    const inputs = container.querySelectorAll<HTMLInputElement>('input[type="file"]');
    setInputFiles(inputs[inputs.length - 1], [pdf("PUC_certificate.pdf"), pdf("scan.pdf")]);
    await waitUntil(() => vault.save.mock.calls.length === 2);
    const kinds = vault.save.mock.calls.map((call) => (call[1] as Vehicle).documents[0]);
    expect(kinds.map((doc) => [doc.title, doc.kind]).sort()).toEqual([
      ["PUC_certificate", "puc"],
      ["scan", "other"],
    ]);
  });

  it("edits a document's validity and moves the vehicle reminder forward", async () => {
    const file = await stored("policy.pdf");
    show(vehicle({ documents: [{ id: "vd-1", kind: "insurance", title: "Policy 2026", file, addedOn: "2026-01-01" }] }));
    expect(container.textContent).toContain("Expires in 20 days");
    click(buttonByLabel(container, /Policy 2026/));
    await waitUntil(() => document.querySelector('[aria-label="Edit details of Policy 2026"]') !== null);
    click(buttonByLabel(document.body, "Edit details of Policy 2026"));
    await waitUntil(() => document.getElementById("vehicle-document-form-expires") !== null);
    const date = document.getElementById("vehicle-document-form-expires") as HTMLInputElement;
    expect(date.value).toBe(insuranceTill.split("-").reverse().join("-"));
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(date, "01-02-2030");
      date.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => (document.getElementById("vehicle-document-form") as HTMLFormElement).requestSubmit());
    expect(vault.save).toHaveBeenCalledTimes(1);
    const saved = vault.save.mock.calls[0][1] as Vehicle;
    expect(saved.documents[0]).toMatchObject({ kind: "insurance", expiresOn: "2030-02-01" });
    expect(saved.insurance.validTill).toBe("2030-02-01");
  });

  it("requires a name when editing details", async () => {
    const file = await stored("rc.pdf");
    show(vehicle({ documents: [{ id: "vd-1", kind: "rc", title: "RC", file, addedOn: "2026-01-01" }] }));
    click(buttonByLabel(container, /^RC/));
    await waitUntil(() => document.querySelector('[aria-label="Edit details of RC"]') !== null);
    click(buttonByLabel(document.body, "Edit details of RC"));
    await waitUntil(() => document.getElementById("vehicle-document-form-title") !== null);
    const title = document.getElementById("vehicle-document-form-title") as HTMLInputElement;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(title, " ");
      title.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => (document.getElementById("vehicle-document-form") as HTMLFormElement).requestSubmit());
    expect(vault.save).not.toHaveBeenCalled();
    expect(title.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(title);
  });

  it("explains that deleting a paper keeps the vehicle's renewal date", async () => {
    const file = await stored("rc.pdf");
    show(vehicle({ documents: [{ id: "vd-1", kind: "rc", title: "RC", file, addedOn: "2026-01-01" }] }));
    click(buttonByLabel(container, /^RC/));
    await waitUntil(() => document.querySelector('[aria-label="Delete RC"]') !== null);
    click(buttonByLabel(document.body, "Delete RC"));
    await waitUntil(() => document.querySelector('[role="alertdialog"]') !== null);
    expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain("The renewal date saved on the vehicle stays as it is.");
  });
});
