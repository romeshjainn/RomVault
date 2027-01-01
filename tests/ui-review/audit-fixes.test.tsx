// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CreditCard, Vehicle } from "@/lib/types";
import { getCardBills, summarizeBills } from "@/lib/card-bills";
import { missesNotification } from "@/lib/important-dates";
import { getStrength } from "@/lib/password-health";
import { isStayUnlocked, setAutoLockMinutes, setStayUnlocked } from "@/lib/vault/preferences";
import { getRenewals } from "@/lib/vehicles";
import { NeedsAttention } from "@/components/vehicles/needs-attention";
import { VehicleForm } from "@/components/vehicles/vehicle-form";
import { creditCard } from "../relations/fixtures";

const session = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
const revealed = vi.hoisted(() => ({ current: null as unknown }));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/lib/vault/session-provider", () => ({ useVaultSession: () => session.current }));
vi.mock("@/lib/vault-store", () => ({
  useVault: () => ({ profile: { name: "Asha", phone: "", email: "", address: "" }, contacts: [], bankAccounts: [], creditCards: [], debitCards: [], preferences: {}, actions: { reveal: async () => revealed.current } }),
}));
vi.mock("@/components/cards/card-scanner", () => ({ CardScanner: () => null }));
vi.mock("@/components/settings/change-master-password-dialog", () => ({ ChangeMasterPasswordDialog: () => null }));
vi.mock("@/components/settings/regenerate-recovery-key-dialog", () => ({ RegenerateRecoveryKeyDialog: () => null }));
vi.mock("@/components/ui/select", () => ({
  Select: ({ onValueChange, children }: { onValueChange: (value: string) => void; children: React.ReactNode }) => (
    <div>
      <button type="button" data-testid="choose-never" onClick={() => onValueChange("0")} />
      {children}
    </div>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: () => null,
  SelectItem: () => null,
}));

const { MasterPasswordSection } = await import("@/components/settings/master-password-section");
const cardForm = await import("@/components/credit-cards/credit-card-form-sheet");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TODAY = "2026-12-02";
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
  registration: { rto: "", registeredOn: "", validTill: "", chassisNumber: "", engineNumber: "", vehicleClass: "LMV" },
  ownership: { owner: "", serial: "", purchasedOn: "", dealer: "" },
  insurance: { provider: "", policyNumber: "", plan: "", idv: "", premium: "", ncb: "", validTill: "" },
  puc: { certificateNumber: "PUC123", centre: "City centre", validTill: "2027-06-01" },
  service: { lastServiceOn: "", nextServiceOn: "", workshop: "" },
  customFields: [],
  documents: [],
  updatedAt: "2026-11-01",
  ...overrides,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 2, 12) });
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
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
  localStorage.clear();
  vi.useRealTimers();
});

function setInput(element: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("credit cards", () => {
  it("keeps the amount owed when it is cleared while editing", async () => {
    const card = creditCard("c1", undefined, {
      outstanding: 5000,
      statements: [{ id: "b1", statementDate: "2026-11-05", dueDate: "2026-12-10", amount: 1200 }],
    });
    revealed.current = card;
    const saved: CreditCard[] = [];
    await act(async () => root.render(<cardForm.CreditCardFormSheet open onOpenChange={() => undefined} card={card} onSave={(next: CreditCard) => saved.push(next)} />));
    const input = document.querySelector<HTMLInputElement>('input[id$="-outstanding"]')!;
    setInput(input, "");
    await act(async () => document.querySelector("form")!.requestSubmit());
    expect(saved).toHaveLength(1);
    expect(saved[0].outstanding).toBe(5000);
    expect(saved[0].statements?.[0].paidOn).toBeUndefined();
  });

  it("loads and saves a surplus as a negative amount owed", async () => {
    const card = creditCard("c1", undefined, { outstanding: -750 });
    revealed.current = card;
    const saved: CreditCard[] = [];
    await act(async () => root.render(<cardForm.CreditCardFormSheet open onOpenChange={() => undefined} card={card} onSave={(next: CreditCard) => saved.push(next)} />));
    const input = document.querySelector<HTMLInputElement>('input[id$="-outstanding"]')!;
    const choice = (name: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((el) => el.textContent === name)!;
    expect(input.value).toBe("750");
    expect(choice("I have a credit balance").getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector(`label[for="${input.id}"]`)!.textContent).toContain("Credit balance on card");
    await act(async () => document.querySelector("form")!.requestSubmit());
    expect(saved[0].outstanding).toBe(-750);

    setInput(input, "900");
    await act(async () => choice("I owe").click());
    await act(async () => document.querySelector("form")!.requestSubmit());
    expect(saved[1].outstanding).toBe(900);
  });

  it("never calls a bill that was not added overdue", () => {
    const owned = creditCard("c1", undefined, { outstanding: 5000, balanceUpdatedOn: "2026-11-20", statementDay: 5, dueDay: 25 });
    const bills = getCardBills(owned, TODAY);
    expect(bills[0]).toMatchObject({ tone: "expected", label: "Bill expected 5 Nov" });
    expect(summarizeBills(bills)).toMatchObject({ overdue: 0, dueSoon: 0 });
  });
});

describe("vehicles", () => {
  it("does not claim papers are in order when dates are missing", () => {
    act(() => root.render(<NeedsAttention renewals={getRenewals(vehicle())} />));
    expect(container.textContent).toBe("Dates not added: Insurance, Registration");
  });

  it("describes service dates without mixing in expiry wording", () => {
    const service = (nextServiceOn: string) => getRenewals(vehicle({ service: { lastServiceOn: "", nextServiceOn, workshop: "" } }))[3].status;
    expect(service("2026-11-27")).toBe("Overdue by 5 days");
    expect(service("2026-12-02")).toBe("Due today");
    expect(service("2027-12-02")).toMatch(/^Due /);
  });

  it("keeps saved PUC details when the vehicle is electric", () => {
    const saved: Vehicle[] = [];
    const puc = vehicle().puc;
    act(() => root.render(<VehicleForm id="vf" vehicle={vehicle({ fuel: "Electric" })} onSave={(next) => saved.push(next)} />));
    act(() => container.querySelector("form")!.requestSubmit());
    expect(saved[0]?.puc).toEqual(puc);
  });
});

describe("auto-lock", () => {
  it("does not turn on stay unlocked when Never is chosen, even if it was on before", () => {
    setStayUnlocked(true);
    setAutoLockMinutes(5);
    setAutoLockMinutes(0);
    expect(isStayUnlocked()).toBe(false);
  });

  it("asks first and only turns it on when confirmed", async () => {
    const setStay = vi.fn();
    const setMinutes = vi.fn();
    session.current = { status: "unlocked", keyringSource: "server", hasRecoveryKey: true, autoLockMinutes: 5, setAutoLockMinutes: setMinutes, lockOnHide: false, stayUnlocked: false, setStayUnlocked: setStay, setLockOnHide: vi.fn(), lock: vi.fn(), biometricStatus: vi.fn(async () => "unsupported") };
    await act(async () => root.render(<MasterPasswordSection />));
    await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="choose-never"]')!.click());
    expect(setMinutes).toHaveBeenCalledWith(0);
    expect(setStay).not.toHaveBeenCalled();
    const confirm = [...document.querySelectorAll("button")].find((button) => button.textContent === "Stay unlocked")!;
    await act(async () => confirm.click());
    expect(setStay).toHaveBeenCalledWith(true);
  });
});

describe("passphrases", () => {
  it("does not call long passphrases weak, but still rejects repetition", () => {
    expect(getStrength("maple river candle otter").weak).toBe(false);
    expect(getStrength("maple river candle otter velvet stone").score).toBe(3);
    expect(getStrength("lotuslotuslotuslotuslotus").weak).toBe(true);
    expect(getStrength("maple river").weak).toBe(true);
  });
});

describe("reminders", () => {
  it("knows when an alert time has already passed", () => {
    const now = new Date(2026, 11, 2, 12);
    expect(missesNotification({ date: TODAY, time: "" }, now)).toBe(true);
    expect(missesNotification({ date: TODAY, time: "18:00" }, now)).toBe(false);
    expect(missesNotification({ date: "2026-12-03", time: "" }, now)).toBe(false);
    expect(missesNotification({ date: "1990-05-01", time: "", isBirthday: true }, now)).toBe(false);
    expect(missesNotification({ date: "", time: "" }, now)).toBe(false);
  });
});
