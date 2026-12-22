// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Vehicle } from "@/lib/types";
import { getRenewals } from "@/lib/vehicles";
import { RenewalsStrip } from "@/components/vehicles/renewals-strip";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

const vehicle = (overrides: Partial<Vehicle> = {}): Vehicle => ({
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
  registration: { rto: "", registeredOn: "", validTill: "2035-01-01", chassisNumber: "", engineNumber: "", vehicleClass: "LMV" },
  ownership: { owner: "", serial: "", purchasedOn: "", dealer: "" },
  insurance: { provider: "", policyNumber: "", plan: "", idv: "", premium: "", ncb: "", validTill: "2026-11-28" },
  puc: { certificateNumber: "", centre: "", validTill: "2026-12-12" },
  service: { lastServiceOn: "", nextServiceOn: "", workshop: "" },
  customFields: [],
  documents: [],
  updatedAt: "2026-11-01",
  ...overrides,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 2, 12) });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe("RenewalsStrip", () => {
  it("shows four tiles in order and colours only the due or expired ones", async () => {
    const onEdit = vi.fn();
    await act(async () => root.render(<RenewalsStrip renewals={getRenewals(vehicle())} onEdit={onEdit} />));
    const tiles = [...container.querySelectorAll<HTMLElement>("li[data-tone]")];
    expect(tiles.map((tile) => tile.getAttribute("data-tone"))).toEqual(["expired", "soon", "valid", "missing"]);
    expect(tiles[0].textContent).toContain("Expired");
    expect(tiles[1].textContent).toContain("10d left");
    expect(tiles[2].textContent).toContain("01-01-2035");
    expect(tiles[3].textContent).toContain("Not added");
    expect(tiles[0].querySelector("button")!.className).toContain("text-destructive");
    expect(tiles[2].querySelector("button")!.className).not.toMatch(/text-(destructive|warning|urgent|info)/);
    await act(async () => tiles[1].querySelector("button")!.click());
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledWith("puc");
  });

  it("marks PUC exempt for electric vehicles", async () => {
    await act(async () => root.render(<RenewalsStrip renewals={getRenewals(vehicle({ fuel: "Electric" }))} />));
    expect(container.querySelectorAll("li[data-tone]")[1].textContent).toContain("Exempt");
  });
});
