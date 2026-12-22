// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Vehicle } from "@/lib/types";
import { VehicleForm } from "@/components/vehicles/vehicle-form";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

const FORM = "vf";
const input = (name: string) => container.querySelector<HTMLInputElement>(`[name="${name}"]:not([type="hidden"])`) ?? (document.getElementById(`${FORM}-${name}`) as HTMLInputElement);

function type(name: string, value: string) {
  const element = input(name);
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function blur(name: string) {
  act(() => {
    input(name).dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  });
}

function submit() {
  act(() => {
    container.querySelector("form")!.requestSubmit();
  });
}

function render(onSave: (vehicle: Vehicle) => void, vehicle?: Vehicle) {
  act(() => root.render(<VehicleForm id={FORM} vehicle={vehicle} onSave={onSave} />));
}

const existing: Vehicle = {
  id: "veh-1",
  type: "car",
  tone: "blue",
  nickname: "Family car",
  make: "Hyundai",
  model: "Creta",
  variant: "",
  fuel: "Diesel",
  colour: "",
  registrationNumber: "OLD 77",
  specs: {},
  registration: { rto: "", registeredOn: "", validTill: "", chassisNumber: "abc", engineNumber: "", vehicleClass: "LMV" },
  ownership: { owner: "", serial: "", purchasedOn: "", dealer: "" },
  insurance: { provider: "", policyNumber: "", plan: "", idv: "about 11 lakh", premium: "", ncb: "35%", validTill: "" },
  puc: { certificateNumber: "", centre: "", validTill: "" },
  service: { lastServiceOn: "", nextServiceOn: "", workshop: "" },
  customFields: [],
  documents: [],
  updatedAt: "2026-01-01T00:00:00.000Z",
  links: [{ collection: "documents", id: "doc-1" }],
};

describe("VehicleForm", () => {
  it("blocks an empty submit, marks required fields and focuses the first one", () => {
    const onSave = vi.fn();
    render(onSave);
    submit();
    expect(onSave).not.toHaveBeenCalled();
    expect(input("make").getAttribute("aria-invalid")).toBe("true");
    expect(input("model").getAttribute("aria-invalid")).toBe("true");
    expect(input("registrationNumber").getAttribute("aria-required")).toBe("true");
    expect(document.activeElement).toBe(input("make"));
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Fix the 3 highlighted fields");
    type("make", "Tata");
    expect(input("make").hasAttribute("aria-invalid")).toBe(false);
  });

  it("opens the collapsed section that holds an invalid field and focuses it", () => {
    const onSave = vi.fn();
    render(onSave, { ...existing, service: { lastServiceOn: "2025-01-01", nextServiceOn: "2025-07-01", workshop: "" } });
    type("lastServiceOn", "01-06-2025");
    type("nextServiceOn", "01-05-2025");
    submit();
    expect(onSave).not.toHaveBeenCalled();
    const next = input("nextServiceOn");
    expect(next.getAttribute("aria-invalid")).toBe("true");
    expect(next.closest("[hidden]")).toBeNull();
    expect(document.activeElement).toBe(next);
    expect(container.textContent).toContain("The next service must be after the last one");
    expect(container.textContent).toContain("Needs a fix");
  });

  it("shows a new vehicle the essentials and keeps the rest in collapsed sections", () => {
    render(vi.fn());
    const section = (name: string) => input(name).closest("[data-slot='accordion-content']");
    for (const name of ["make", "model", "registrationNumber", "registrationValidTill", "insuranceValidTill", "pucValidTill"]) expect(section(name)).toBeNull();
    for (const name of ["nickname", "variant", "year", "chassisNumber", "engineNumber", "owner", "policyNumber", "rto", "dealer", "plan", "idv", "premium", "odometerKm", "workshop", "pucCentre"]) expect(section(name)?.getAttribute("data-state")).toBe("closed");
  });

  it("uses the right input attributes for codes, numbers and money", () => {
    render(vi.fn(), { ...existing, year: 2021, registration: { ...existing.registration, registeredOn: "2021-05-01" }, service: { ...existing.service, odometerKm: 10 } });
    const plate = input("registrationNumber");
    expect([plate.type, plate.getAttribute("autocomplete"), plate.getAttribute("autocapitalize")]).toEqual(["text", "off", "characters"]);
    expect(input("odometerKm").inputMode).toBe("numeric");
    expect(input("year").maxLength).toBe(4);
    expect(input("idv").inputMode).toBe("decimal");
    expect(input("registeredOn").placeholder).toBe("dd-mm-yyyy");
    const hint = document.getElementById(`${FORM}-registrationNumber-hint`);
    expect(hint?.textContent).toMatch(/BH series/);
    expect(input("registrationNumber").getAttribute("aria-describedby")).toBe(`${FORM}-registrationNumber-hint`);
  });

  it("normalises values on save without losing leading zeros", () => {
    const onSave = vi.fn();
    render(onSave);
    type("make", " Tata ");
    type("model", "Nexon EV");
    type("registrationNumber", "22bh0042aa");
    blur("registrationNumber");
    expect(input("registrationNumber").value).toBe("22 BH 0042 AA");
    type("chassisNumber", "ma3fjeb1s00123456");
    type("engineNumber", "00k12mn0123");
    submit();
    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0][0] as Vehicle;
    expect(saved).toMatchObject({
      make: "Tata",
      model: "Nexon EV",
      registrationNumber: "22 BH 0042 AA",
      registration: { chassisNumber: "MA3FJEB1S00123456", engineNumber: "00K12MN0123", vehicleClass: "LMV" },
    });
    expect(saved.id).toMatch(/^veh/);
  });

  it("still edits extra details a vehicle already has", () => {
    const onSave = vi.fn();
    render(onSave, { ...existing, year: 2021, insurance: { ...existing.insurance, idv: "₹10,00,000", premium: "₹20,000" }, service: { ...existing.service, odometerKm: 10 } });
    type("year", "2023");
    type("odometerKm", "42500");
    blur("odometerKm");
    expect(input("odometerKm").value).toBe("42,500");
    type("idv", "1140000");
    type("premium", "24860.5");
    submit();
    expect(onSave.mock.calls[0][0]).toMatchObject({ year: 2023, insurance: { idv: "₹11,40,000", premium: "₹24,860.50" }, service: { odometerKm: 42500 } });
  });

  it("rejects a premium above the IDV and a bad plate", () => {
    const onSave = vi.fn();
    render(onSave, { ...existing, insurance: { ...existing.insurance, idv: "₹10,00,000", premium: "₹20,000" } });
    type("registrationNumber", "ZZ12AB1234");
    type("idv", "50000");
    type("premium", "60000");
    submit();
    expect(onSave).not.toHaveBeenCalled();
    expect(input("registrationNumber").getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(`${FORM}-premium-error`)?.textContent).toMatch(/more than the IDV/);
    expect(document.activeElement).toBe(input("registrationNumber"));
  });

  it("keeps unchanged legacy values, links and other fields when editing", () => {
    const onSave = vi.fn();
    render(onSave, existing);
    expect(input("idv").value).toBe("about 11 lakh");
    type("owner", "Asha Rao");
    submit();
    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0][0] as Vehicle;
    expect(saved).toMatchObject({
      id: "veh-1",
      ownership: { owner: "Asha Rao" },
      registrationNumber: "OLD 77",
      registration: { chassisNumber: "abc" },
      insurance: { idv: "about 11 lakh", ncb: "35%" },
      links: [{ collection: "documents", id: "doc-1" }],
    });
  });

  it("validates custom fields and focuses the broken one", () => {
    const onSave = vi.fn();
    render(onSave, existing);
    const add = [...container.querySelectorAll("button")].find((button) => button.textContent?.includes("Add field"))!;
    act(() => add.click());
    const value = container.querySelector<HTMLInputElement>('[aria-label="Custom field 1 value"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(value, "1800 123");
      value.dispatchEvent(new Event("input", { bubbles: true }));
    });
    submit();
    expect(onSave).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Field 1: Add a label for this field");
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Custom field 1 name");
  });
});
