import { describe, expect, it } from "vitest";
import type { Vehicle } from "@/lib/types";
import {
  documentExpiry,
  documentSlots,
  formatMoneyText,
  guessDocumentKind,
  licenceCover,
  moneyTextToInput,
  normalizeVehicleCode,
  parseNcb,
  validateModelYear,
  validateVehicleForm,
  vehicleFormValues,
  vehicleName,
  vehiclePaperDocument,
  withRenewal,
  withKindExpiry,
  type VehicleFormValues,
} from "@/lib/vehicles";

const TODAY = "2026-11-29";

function vehicle(overrides: Partial<Vehicle> = {}): Vehicle {
  return {
    id: "veh-1",
    type: "car",
    tone: "blue",
    nickname: "",
    make: "Hyundai",
    model: "Creta",
    variant: "",
    fuel: "Petrol",
    colour: "",
    registrationNumber: "MH 12 AB 1234",
    specs: {},
    registration: { rto: "", registeredOn: "", validTill: "2039-01-01", chassisNumber: "", engineNumber: "", vehicleClass: "LMV" },
    ownership: { owner: "", serial: "", purchasedOn: "", dealer: "" },
    insurance: { provider: "", policyNumber: "", plan: "", idv: "₹11,40,000", premium: "24860", ncb: "35%", validTill: "2027-03-01" },
    puc: { certificateNumber: "", centre: "", validTill: "2027-01-01" },
    service: { lastServiceOn: "", nextServiceOn: "", workshop: "" },
    customFields: [],
    documents: [],
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function values(overrides: Partial<VehicleFormValues> = {}): VehicleFormValues {
  return { ...vehicleFormValues(), make: "Hyundai", model: "Creta", registrationNumber: "MH12AB1234", ...overrides };
}

const check = (overrides: Partial<VehicleFormValues>, options: Parameters<typeof validateVehicleForm>[1] = {}) =>
  validateVehicleForm(values(overrides), { today: TODAY, ...options });

describe("validateVehicleForm", () => {
  it("requires make, model and registration number", () => {
    expect(validateVehicleForm(vehicleFormValues(), { today: TODAY })).toMatchObject({
      make: expect.any(String),
      model: expect.any(String),
      registrationNumber: "Enter the registration number",
    });
    expect(check({})).toEqual({});
  });

  it("accepts regular and BH series plates and rejects malformed ones", () => {
    expect(check({ registrationNumber: "22 BH 1234 AA" })).toEqual({});
    expect(check({ registrationNumber: "ka-01-ab-0042" })).toEqual({});
    expect(check({ registrationNumber: "MH 12 AB 12345" }).registrationNumber).toBeTruthy();
    expect(check({ registrationNumber: "19 BH 1234 AA" }).registrationNumber).toMatch(/BH series/);
    expect(check({ registrationNumber: "ZZ 12 AB 1234" }).registrationNumber).toMatch(/state code/);
  });

  it("checks chassis and engine numbers as alphanumeric codes", () => {
    expect(check({ chassisNumber: "MA3FJEB1S00123456", engineNumber: "K12MN0012345" })).toEqual({});
    expect(check({ chassisNumber: "MA3FJEB1S0O123456" }).chassisNumber).toMatch(/I, O or Q/);
    expect(check({ engineNumber: "AB#12" }).engineNumber).toBeTruthy();
  });

  it("bounds the model year", () => {
    expect(validateModelYear("2027", { currentYear: 2026 })).toBeNull();
    expect(validateModelYear("2028", { currentYear: 2026 })).toMatch(/after 2027/);
    expect(validateModelYear("1899")).toMatch(/too far/);
    expect(validateModelYear("21")).toMatch(/4-digit/);
    expect(check({ year: "20a4" }).year).toBeTruthy();
  });

  it("validates odometer, money and no-claim bonus", () => {
    expect(check({ odometerKm: "42,500", idv: "11,40,000", premium: "24,860.50", ncb: "35" })).toEqual({});
    expect(check({ odometerKm: "42.5" }).odometerKm).toBeTruthy();
    expect(check({ idv: "12.345" }).idv).toMatch(/2 decimal/);
    expect(check({ idv: "50,000", premium: "60,000" }).premium).toMatch(/more than the IDV/);
    expect(check({ ncb: "30" }).ncb).toBeTruthy();
  });

  it("enforces logical date ordering", () => {
    expect(check({ registeredOn: "2027-01-01" }).registeredOn).toMatch(/future/);
    expect(check({ purchasedOn: "2027-01-01" }).purchasedOn).toMatch(/future/);
    expect(check({ registeredOn: "2022-05-01", registrationValidTill: "2022-04-01" }).registrationValidTill).toMatch(/after the registration/);
    expect(check({ lastServiceOn: "2026-06-01", nextServiceOn: "2026-05-01" }).nextServiceOn).toMatch(/after the last/);
    expect(check({ year: "2024", registeredOn: "2021-01-01" }).registeredOn).toMatch(/before the model year/);
    expect(check({ year: "2024", registeredOn: "2023-12-20" })).toEqual({});
    expect(check({ insuranceValidTill: "2020-01-01" })).toEqual({});
  });

  it("skips PUC checks for electric vehicles", () => {
    expect(check({ pucNumber: "#bad", pucValidTill: "nope" }, { electric: true })).toEqual({});
    expect(check({ pucNumber: "#bad" }).pucNumber).toBeTruthy();
  });

  it("lets unchanged legacy values through when editing", () => {
    const original = values({ registrationNumber: "OLD-FORMAT-99", chassisNumber: "short", idv: "11 lakh" });
    expect(validateVehicleForm(original, { original, today: TODAY })).toEqual({});
    expect(validateVehicleForm({ ...original, chassisNumber: "ab#" }, { original, today: TODAY }).chassisNumber).toBeTruthy();
  });

  it("limits text and spec lengths", () => {
    expect(check({ make: "x".repeat(41) }).make).toMatch(/40 characters/);
    expect(validateVehicleForm({ ...values(), specs: { body: "y".repeat(41) } }, { today: TODAY, specKeys: ["body"] })["spec.body"]).toBeTruthy();
  });
});

describe("form values and normalising", () => {
  it("maps stored money and NCB into editable text", () => {
    const form = vehicleFormValues(vehicle({ service: { odometerKm: 38412, lastServiceOn: "", nextServiceOn: "", workshop: "" } }));
    expect(form).toMatchObject({ idv: "11,40,000", premium: "24,860", ncb: "35", odometerKm: "38,412" });
    expect(moneyTextToInput("about 11 lakh")).toBe("about 11 lakh");
    expect(formatMoneyText("1140000")).toBe("₹11,40,000");
    expect(formatMoneyText("24860.5")).toBe("₹24,860.50");
    expect(parseNcb("35 %")).toBe("35");
    expect(parseNcb("High")).toBeUndefined();
  });

  it("formats plates and keeps leading zeros in codes", () => {
    expect(normalizeVehicleCode("registrationNumber", "mh12ab0042")).toBe("MH 12 AB 0042");
    expect(normalizeVehicleCode("registrationNumber", "22bh1234aa")).toBe("22 BH 1234 AA");
    expect(normalizeVehicleCode("engineNumber", "00k12 mn 0123")).toBe("00K12MN0123");
    expect(normalizeVehicleCode("chassisNumber", "ma3-fjeb1s00123456")).toBe("MA3FJEB1S00123456");
    expect(normalizeVehicleCode("registrationNumber", "Old 1", "Old 1")).toBe("Old 1");
  });

  it("names vehicles with a fallback", () => {
    expect(vehicleName({ nickname: "", make: "", model: "" })).toBe("Untitled vehicle");
    expect(vehicleName({ nickname: "Blue", make: "Tata", model: "Nexon" })).toBe("Blue");
  });
});

describe("licence cover", () => {
  it("only says covered for a current licence that lists the class", () => {
    expect(licenceCover(undefined, "LMV").tone).toBe("neutral");
    expect(licenceCover({ classes: " ", expired: false }, "LMV")).toMatchObject({ tone: "neutral", text: expect.stringContaining("not added") });
    expect(licenceCover({ classes: "LMV, MCWG", expired: true }, "LMV").tone).toBe("warning");
    expect(licenceCover({ classes: "MCWG", expired: false }, "LMV").tone).toBe("warning");
    expect(licenceCover({ classes: "LMV", expired: false }, "LMV").tone).toBe("good");
  });
});

describe("document slots and expiry", () => {
  it("drops the PUC slot for electric vehicles", () => {
    expect(documentSlots({ fuel: "Petrol" })).toEqual(["rc", "insurance", "puc", "invoice", "service"]);
    expect(documentSlots({ fuel: "Electric" })).not.toContain("puc");
  });

  it("derives a document's validity from its own date, then the vehicle", () => {
    const v = vehicle();
    expect(documentExpiry(v, { kind: "insurance" })).toBe("2027-03-01");
    expect(documentExpiry(v, { kind: "insurance", expiresOn: "2026-03-01" })).toBe("2027-03-01");
    expect(documentExpiry(v, { kind: "insurance", expiresOn: "2028-03-01" })).toBe("2028-03-01");
    expect(documentExpiry(v, { kind: "invoice", expiresOn: "2026-03-01" })).toBeUndefined();
    expect(documentExpiry(vehicle({ fuel: "Electric" }), { kind: "puc" })).toBeUndefined();
  });

  it("moves the vehicle renewal date forward only", () => {
    const v = vehicle();
    expect(withKindExpiry(v, "insurance", "2028-03-01").insurance.validTill).toBe("2028-03-01");
    expect(withKindExpiry(v, "insurance", "2026-03-01")).toBe(v);
    expect(withKindExpiry(v, "rc", "2040-01-01").registration.validTill).toBe("2040-01-01");
    expect(withKindExpiry(vehicle({ puc: undefined }), "puc", "2027-06-01").puc).toEqual({ certificateNumber: "", centre: "", validTill: "2027-06-01" });
    expect(withKindExpiry(vehicle({ fuel: "Electric", puc: undefined }), "puc", "2027-06-01").puc).toBeUndefined();
    expect(withKindExpiry(v, "invoice", "2030-01-01")).toBe(v);
  });

  it("guesses document kinds from file names", () => {
    expect(guessDocumentKind("Creta_Insurance_2026.pdf")).toBe("insurance");
    expect(guessDocumentKind("PUC-certificate.jpg")).toBe("puc");
    expect(guessDocumentKind("RC smart card.png")).toBe("rc");
    expect(guessDocumentKind("dealer-invoice.pdf")).toBe("invoice");
    expect(guessDocumentKind("job card 40k service.pdf")).toBe("service");
    expect(guessDocumentKind("scan0001.pdf")).toBe("other");
    expect(guessDocumentKind("circus.pdf")).toBe("other");
  });
});

describe("renewals and paper sharing", () => {
  it("sets the renewed date and policy number", () => {
    const v = vehicle();
    expect(withRenewal(v, "insurance", "2028-01-01", "AB-1").insurance).toMatchObject({ validTill: "2028-01-01", policyNumber: "AB-1" });
    expect(withRenewal(v, "registration", "2040-01-01").registration.validTill).toBe("2040-01-01");
    expect(withRenewal(v, "service", "2027-05-01").service.nextServiceOn).toBe("2027-05-01");
    expect(withRenewal(vehicle({ puc: undefined }), "puc", "2027-06-01").puc).toEqual({ certificateNumber: "", centre: "", validTill: "2027-06-01" });
  });

  it("describes a vehicle paper as a shareable document without changing the vehicle", () => {
    const file = { id: "f1", name: "rc.pdf", kind: "pdf" as const, sizeKb: 4 };
    const paper = { id: "vd-1", kind: "rc" as const, title: "RC card", file, addedOn: "2026-01-02" };
    const v = vehicle({ documents: [paper] });
    const doc = vehiclePaperDocument(v, paper);
    expect(doc).toMatchObject({ id: "vd-1", type: "custom", title: "RC card", customTypeLabel: "Registration certificate", files: [file] });
    expect(doc.customFields.map((field) => field.value)).toContain(v.registrationNumber);
    expect(v.documents).toEqual([paper]);
  });
});
