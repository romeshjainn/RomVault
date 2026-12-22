// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Car } from "lucide-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VaultDocument } from "@/lib/types";
import type { ExpiringItem } from "@/lib/selectors";
import { todayIso } from "@/lib/format";
import { attentionEntries, DocumentList, type DocumentListLayout } from "@/components/documents/document-list";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function shiftDays(days: number) {
  const date = new Date(`${todayIso()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const file = { id: "f", name: "a.pdf", kind: "pdf" as const, sizeKb: 10 };

const doc = (id: string, extra: Partial<VaultDocument> = {}): VaultDocument => ({
  id,
  type: "custom",
  title: id,
  holder: "",
  number: "",
  issuer: "",
  values: {},
  customFields: [],
  files: [file],
  updatedAt: "2026-11-01T10:00:00.000Z",
  ...extra,
});

const vehicleAlert = (days: number): ExpiringItem => ({
  id: "veh-ins",
  title: "Creta insurance",
  subtitle: "Acko",
  date: shiftDays(days),
  status: { tone: days < 0 ? "expired" : "urgent", days, label: days < 0 ? "Expired" : `Expires in ${days} days` },
  href: "/vehicle?id=veh",
  icon: Car,
});

const docs = () => [
  doc("Pinned ID", { pinnedAt: "2026-11-01T00:00:00.000Z", type: "aadhaar", number: "123412341234", values: {} }),
  doc("Valid insurance", { expiresOn: shiftDays(300) }),
  doc("Expired policy", { expiresOn: shiftDays(-3) }),
  doc("No file", { files: [] }),
  doc("Due soon", { expiresOn: shiftDays(20) }),
];

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function render(layout: DocumentListLayout, list = docs(), vehicleAlerts: ExpiringItem[] = []) {
  await act(async () => {
    root.render(<DocumentList documents={list} layout={layout} vehicleAlerts={vehicleAlerts} onOpen={() => undefined} onAction={() => undefined} onAddToSet={() => undefined} />);
  });
}

function titles(scope: ParentNode = container) {
  return [...scope.querySelectorAll("[data-slot=document-title]")].map((el) => el.textContent);
}

describe("attentionEntries", () => {
  it("orders expired, due and vehicle renewals by days and leaves out missing-info and pinned documents", () => {
    const entries = attentionEntries(docs(), [vehicleAlert(5)]);
    expect(entries.map((entry) => (entry.kind === "document" ? entry.doc.title : entry.item.title))).toEqual([
      "Expired policy",
      "Creta insurance",
      "Due soon",
    ]);
  });
});

describe("DocumentList", () => {
  it("puts pinned first, then a global Needs attention group, then categories", async () => {
    await render("grouped", docs(), [vehicleAlert(5)]);
    const sections = [...container.querySelectorAll("section")].map((section) => section.getAttribute("aria-labelledby"));
    expect(sections.slice(0, 2)).toEqual(["group-pinned", "group-attention"]);
    const attention = container.querySelector('section[aria-labelledby="group-attention"]')!;
    expect(titles(attention)).toEqual(["Expired policy", "Due soon"]);
    expect(attention.querySelector("a[href='/vehicle?id=veh']")?.textContent).toContain("Creta insurance");
    expect(titles()).toEqual(["Pinned ID", "Expired policy", "Due soon", "Valid insurance", "No file"]);
    expect(container.querySelector('[aria-label="Missing information"]')).not.toBeNull();
  });

  it("flattens categories for other sorts but keeps pinned on top and sets collapsed", async () => {
    const list = [docs()[0], doc("B", { set: "Bills" }), doc("Zeta"), doc("A", { set: "Bills" })];
    await render("flat", list);
    expect(container.querySelector('section[aria-labelledby="group-attention"]')).toBeNull();
    expect(container.querySelectorAll("h3")).toHaveLength(1);
    expect(titles()).toEqual(["Pinned ID", "Zeta"]);
    expect(container.querySelector('[aria-label="Open set Bills, 2 documents"]')).not.toBeNull();
  });

  it("says how many documents in a closed set are missing info", async () => {
    await render("grouped", [doc("A", { set: "Bills" }), doc("B", { set: "Bills", files: [] })]);
    expect(container.textContent).toContain("2 documents in this set · 1 missing info");
  });

  it("renders a plain list without groups when filtered", async () => {
    await render("plain", docs(), [vehicleAlert(5)]);
    expect(container.querySelectorAll("section")).toHaveLength(0);
    expect(titles()).toHaveLength(5);
    expect(container.querySelectorAll("[data-slot=vehicle-alert]")).toHaveLength(1);
  });
});
