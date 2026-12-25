import { describe, expect, it } from "vitest";
import { MAX_RENEWAL_NOTIFICATIONS, planRenewalReminders } from "@/lib/reminders/plan";
import { getRenewals } from "@/lib/vehicles";
import { localDateIso } from "@/lib/format";
import type { VaultDocument, Vehicle } from "@/lib/types";

const now = new Date(2026, 0, 1, 8);

const doc = (patch: Partial<VaultDocument> = {}): VaultDocument => ({
  id: "d1",
  type: "passport",
  title: "Passport K1234567",
  holder: "",
  number: "K1234567",
  issuer: "",
  values: {},
  customFields: [],
  files: [],
  expiresOn: "2026-06-30",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...patch,
});

const vehicle = (patch: Partial<Vehicle> = {}): Vehicle => ({
  id: "v1",
  type: "car",
  tone: "blue" as Vehicle["tone"],
  nickname: "MH04 AB 1234",
  make: "",
  model: "",
  variant: "",
  fuel: "Petrol",
  colour: "",
  registrationNumber: "MH04AB1234",
  specs: {},
  registration: { rto: "", registeredOn: "", validTill: "", chassisNumber: "", engineNumber: "", vehicleClass: "LMV" },
  ownership: { owner: "", serial: "", purchasedOn: "", dealer: "" },
  insurance: { provider: "", policyNumber: "POL99", plan: "", idv: "", premium: "", ncb: "", validTill: "2026-03-01" },
  service: { lastServiceOn: "", nextServiceOn: "", workshop: "" },
  customFields: [],
  documents: [],
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...patch,
});

describe("planRenewalReminders", () => {
  it("uses each document's reminderDays, a 7-day notice and the expiry day without exposing numbers", () => {
    const { planned } = planRenewalReminders([doc({ reminderDays: 30 })], [vehicle()], { hour: 9, now });
    expect(planned.filter((entry) => entry.group === "d1:2026-06-30").map((entry) => localDateIso(new Date(entry.at)))).toEqual(["2026-05-31", "2026-06-23", "2026-06-30"]);
    expect(planned).toHaveLength(5);
    expect(JSON.stringify(planned.map(({ title, body }) => [title, body]))).not.toMatch(/K1234567|MH04|POL99/);
  });

  it("notifies once for a vehicle policy also saved as a linked document, with its window", () => {
    const linked = doc({ type: "insurance", expiresOn: "2026-03-01", reminderDays: 7, links: [{ collection: "vehicles", id: "v1" }] });
    const { planned, activeGroups } = planRenewalReminders([linked], [vehicle()], { hour: 9, now });
    expect([...activeGroups]).toEqual(["d1:2026-03-01"]);
    expect(planned.map((entry) => localDateIso(new Date(entry.at)))).toEqual(["2026-02-22", "2026-03-01"]);
  });

  it("keeps only the soonest notifications under the cap", () => {
    const many = Array.from({ length: 80 }, (_, index) => doc({ id: `d${index}` }));
    expect(planRenewalReminders(many, [], { hour: 9, now }).planned).toHaveLength(MAX_RENEWAL_NOTIFICATIONS);
  });

  it("narrows vehicle insurance urgency to the linked document's window", () => {
    const soon = new Date();
    soon.setDate(soon.getDate() + 30);
    const date = localDateIso(soon);
    const car = vehicle({ insurance: { ...vehicle().insurance, validTill: date } });
    const linked = doc({ type: "insurance", expiresOn: date, reminderDays: 7, links: [{ collection: "vehicles", id: "v1" }] });
    expect(getRenewals(car)[0].tone).toBe("upcoming");
    expect(getRenewals(car, [linked])[0].tone).toBe("valid");
  });
});
