// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VaultState } from "@/lib/vault-store";
import { account, creditCard, doc, note } from "../relations/fixtures";
import { vaultState } from "./fixtures";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  lock: vi.fn(),
  state: null as unknown as VaultState,
  session: {} as Record<string, unknown>,
  toggleOffline: vi.fn(),
  meta: {} as Record<string, { createdAt: string; updatedAt: string; accessedAt?: string }>,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: mocks.push, replace: () => undefined, refresh: () => undefined, prefetch: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/vault/session-provider", () => ({ useVaultSession: () => mocks.session }));
vi.mock("@/app/(auth)/actions", () => ({ signOut: async () => undefined, getLoginParams: async () => ({ mode: "legacy" }) }));
vi.mock("@/app/(app)/settings/actions", () => ({ changeAccountPassword: async () => ({ status: "idle" }) }));
vi.mock("@/components/settings/use-offline-toggle", () => ({
  useOfflineToggle: () => ({ enabled: false, busy: false, canToggle: true, reason: null, toggle: mocks.toggleOffline }),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/vault-store", () => ({
  useVault: () => mocks.state,
  useItemMeta: () => mocks.meta,
  useVaultSync: () => ({ engine: null, status: null }),
}));

const { CommandSearch } = await import("@/components/layout/command-search");
const { DashboardView } = await import("@/components/dashboard/dashboard-view");
const { ProfileFieldRow } = await import("@/components/settings/profile-field-row");
const { validateDateOfBirth } = await import("@/lib/validation");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 29, 12, 0, 0));
  mocks.push.mockReset();
  mocks.meta = {};
  mocks.session = { lock: mocks.lock, status: "unlocked", userId: "u1", hasRecoveryKey: true, autoLockMinutes: 5, lockOnHide: true, stayUnlocked: false, setStayUnlocked: vi.fn() };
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
  vi.useRealTimers();
});

async function render(node: React.ReactNode) {
  await act(async () => root.render(node));
}

async function typeInto(input: HTMLInputElement, value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function key(target: EventTarget, init: KeyboardEventInit) {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
  });
}

function buttonByText(scope: ParentNode, text: string) {
  const match = [...scope.querySelectorAll("button")].find((button) => button.textContent?.trim() === text);
  if (!match) throw new Error(`No button "${text}"`);
  return match;
}

describe("CommandSearch", () => {
  beforeEach(() => {
    mocks.state = vaultState({
      notes: [note("n1", { title: "Goa trip", content: "Book the ferry tickets for Friday.", tags: ["holiday"] })],
      documents: [doc("d1", { title: "Passport", tags: ["travel"] })],
    });
    mocks.meta = { d1: { createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-27T00:00:00Z" } };
  });

  it("opens with Ctrl+K, shows recent items, searches note content and opens the deep link with the keyboard", async () => {
    await render(<CommandSearch />);
    await key(window, { key: "k", ctrlKey: true });

    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain("Recent");
    expect(dialog.textContent).toContain("Passport");

    const input = dialog.querySelector("input")!;
    await typeInto(input, "ferry");
    const options = [...dialog.querySelectorAll('[role="option"]')];
    expect(options[0].textContent).toContain("Goa trip");
    expect(options[0].textContent).toContain("Note: Book the ferry tickets for Friday.");
    expect(dialog.querySelector('[role="status"]')?.textContent).toBe("1 matching item");

    await key(input, { key: "Enter" });
    expect(mocks.push).toHaveBeenCalledWith("/notes?id=n1");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("shows a no-results state and offers add actions matching the query", async () => {
    await render(<CommandSearch />);
    await key(window, { key: "k", metaKey: true });
    const dialog = document.querySelector('[role="dialog"]')!;
    const input = dialog.querySelector("input")!;

    await typeInto(input, "zzzz");
    expect(dialog.textContent).toContain("No results for");

    await typeInto(input, "add note");
    const add = [...dialog.querySelectorAll('[role="option"]')].find((option) => option.textContent?.includes("Add note"));
    expect(add).toBeDefined();
    await act(async () => (add as HTMLElement).click());
    expect(mocks.push).toHaveBeenCalledWith("/notes?new=1");
  });

  it("finds bills and dates and runs actions like locking the vault", async () => {
    const rent = { id: "r1", title: "Rent", date: "2026-11-30", files: [], urls: [], notify: false, bill: { amount: 25000 }, createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-01T00:00:00Z" };
    mocks.state = vaultState({}, { reminders: [rent] } as unknown as Partial<VaultState>);
    await render(<CommandSearch />);
    await key(window, { key: "k", ctrlKey: true });
    const dialog = document.querySelector('[role="dialog"]')!;
    const input = dialog.querySelector("input")!;

    await typeInto(input, "rent");
    expect(dialog.textContent).toContain("Bills & dates");
    await key(input, { key: "Enter" });
    expect(mocks.push).toHaveBeenCalledWith("/notes/dates?id=r1");

    await key(window, { key: "k", ctrlKey: true });
    const reopened = document.querySelector('[role="dialog"]')!;
    await typeInto(reopened.querySelector("input")!, "lock");
    const lock = [...reopened.querySelectorAll('[role="option"]')].find((option) => option.textContent?.includes("Lock vault"));
    await act(async () => (lock as HTMLElement).click());
    expect(mocks.lock).toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("opens the keyboard shortcuts from the actions", async () => {
    await render(<CommandSearch />);
    await key(window, { key: "k", ctrlKey: true });
    const dialog = document.querySelector('[role="dialog"]')!;
    await typeInto(dialog.querySelector("input")!, "keyboard");
    await act(async () => (dialog.querySelector('[role="option"]') as HTMLElement).click());
    expect(document.body.textContent).toContain("Expand or collapse the sidebar");
  });

  it("copies a password from the results and jumps to a settings section", async () => {
    const login = { id: "p1", name: "Netflix", url: "", username: "me@example.com", password: "•".repeat(12), category: "other", notes: "", customFields: [], updatedAt: "2026-11-01T00:00:00Z" };
    const reveal = vi.fn().mockResolvedValue({ ...login, password: "s3cret!" });
    mocks.state = vaultState({}, { credentials: [login], actions: { reveal } } as unknown as Partial<VaultState>);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await render(<CommandSearch />);
    await key(window, { key: "k", ctrlKey: true });
    const dialog = document.querySelector('[role="dialog"]')!;
    await typeInto(dialog.querySelector("input")!, "netflix");
    const options = [...dialog.querySelectorAll<HTMLElement>('[role="option"]')];
    await act(async () => options.filter((option) => option.textContent?.includes("Netflix"))[1].click());
    expect(reveal).toHaveBeenCalledWith("credentials", "p1");
    expect(writeText).toHaveBeenCalledWith("s3cret!");

    await key(window, { key: "k", ctrlKey: true });
    const reopened = document.querySelector('[role="dialog"]')!;
    await typeInto(reopened.querySelector("input")!, "appearance");
    const setting = [...reopened.querySelectorAll<HTMLElement>('[role="option"]')].find((option) => option.textContent?.includes("Settings: Appearance"));
    await act(async () => setting!.click());
    expect(mocks.push).toHaveBeenCalledWith("/settings/appearance");
  });
});

const dueBill = { id: "b1", statementDate: "2026-11-05", dueDate: "2026-11-25", amount: 300 };

describe("DashboardView", () => {
  it("shows exactly three money stats from the financial summary and drops the old sections", async () => {
    mocks.state = vaultState(
      {
        documents: [doc("d1", { title: "Passport", expiresOn: "2026-12-09" }), doc("d2", { title: "PAN" })],
        bankAccounts: [account("a1", { balance: 1000 })],
        creditCards: [creditCard("cc1", undefined, { outstanding: 300, statements: [dueBill] })],
        notes: [note("n1")],
      },
      { preferences: { maskByDefault: false, moneyOwed: [{ id: "o1", name: "Rent", amount: 0.1 }, { id: "o2", name: "Loan", amount: 0.2 }] } } as unknown as Partial<VaultState>,
    );
    mocks.meta = { n1: { createdAt: "2026-11-20T00:00:00Z", updatedAt: "2026-11-20T00:00:00Z" } };
    await render(<DashboardView />);

    const stats = container.querySelector('[aria-label="Money at a glance"]')!;
    expect(stats.querySelectorAll("a")).toHaveLength(3);
    expect(stats.textContent).toContain("Total money₹1,000");
    expect(stats.textContent).toContain("Credit card dues₹300");
    expect(stats.textContent).toContain("Money you owe₹0.3");
    for (const label of ["Your vault", "Quick actions"]) expect(container.textContent).toContain(label);
    for (const label of ["Coming up", "Recent activity", "After card dues"]) expect(container.textContent).not.toContain(label);
    expect([...container.querySelectorAll("h2")].map((h) => h.textContent)).not.toContain("Security");
    expect(container.textContent).toContain("1 card bill needs attention and 1 item to renew");
    expect(container.textContent).not.toContain("Search your vault");

    const attention = container.querySelector("#home-attention")!;
    const rows = [...attention.querySelectorAll("li a")];
    expect(rows.map((row) => row.getAttribute("href"))).toContain("/documents?id=d1");
    expect(attention.textContent).toContain("Passport");
    const statusLinks = [...container.querySelectorAll("header a")].map((a) => a.getAttribute("href"));
    expect(statusLinks).toEqual(["/credit-cards", "#home-attention"]);
    const [, cardsTile, debtsTile] = [...stats.querySelectorAll("a")];
    expect(cardsTile.textContent).toContain("Next due");
    expect(debtsTile.textContent).toContain("2 people");
    expect(debtsTile.querySelector(".text-destructive")).toBeNull();
    expect(stats.querySelector(".font-sans")).toBeNull();
  });

  it("never says all caught up while a card bill is due", async () => {
    mocks.state = vaultState({ creditCards: [creditCard("cc1", undefined, { outstanding: 300, statements: [dueBill] })] });
    await render(<DashboardView />);
    const attention = container.querySelector("#home-attention")!;
    expect(attention.textContent).not.toContain("All caught up");
    expect(attention.textContent).toContain("Only card bills need attention");
  });

  it("asks for a bill that was not added without calling it due", async () => {
    mocks.state = vaultState({ creditCards: [creditCard("cc1", undefined, { outstanding: 300, statements: undefined })] });
    await render(<DashboardView />);
    const bills = container.querySelector("#home-bills")!.closest("section")!;
    expect(bills.textContent).toContain("Bill expected 5 Nov");
    expect(bills.textContent).not.toMatch(/overdue|days left|Due /);
    expect(container.querySelector("#home-attention")!.textContent).not.toContain("All caught up");
  });

  it("says all caught up when nothing is due, and flags a missing recovery key and an old backup", async () => {
    mocks.state = vaultState({ documents: [doc("d1", { title: "PAN" })] });
    await render(<DashboardView />);
    expect(container.querySelector("#home-attention")!.textContent).toContain("All caught up");
    expect(container.textContent).toContain("Everything is up to date");

    mocks.session = { ...mocks.session, hasRecoveryKey: false };
    mocks.state = vaultState(
      { documents: [doc("d1", { title: "PAN" })] },
      { preferences: { maskByDefault: false, lastBackupAt: "2026-10-13T09:00:00Z" } } as unknown as Partial<VaultState>
    );
    await render(<DashboardView />);
    const attention = container.querySelector("#home-attention")!;
    expect(attention.textContent).not.toContain("All caught up");
    const hrefs = [...attention.querySelectorAll("li a")].map((a) => [a.getAttribute("href"), a.textContent]);
    expect(hrefs).toEqual([
      ["/settings/security", "Create a recovery keyWithout one you could lose access"],
      ["/settings/data", "Last backup 47 days agoBack up again"],
    ]);
  });

  it("offers backup, offline, change password and stay unlocked, and says what stay unlocked changes", async () => {
    mocks.state = vaultState({ documents: [doc("d1", { title: "PAN" })] });
    await render(<DashboardView />);

    const actions = [...container.querySelectorAll("section")].find((section) => section.querySelector("h2")?.textContent === "Quick actions")!;
    for (const label of ["Backup", "Offline mode", "Change master password", "Stay unlocked"]) expect(actions.textContent).toContain(label);
    const [offlineSwitch, stay] = [...actions.querySelectorAll<HTMLButtonElement>('button[role="switch"]')];
    expect(offlineSwitch.disabled).toBe(false);
    await act(async () => offlineSwitch.click());
    expect(mocks.toggleOffline).toHaveBeenCalledWith(true);
    expect(stay.disabled).toBe(false);
    expect(actions.textContent).toContain("Also turns off auto-lock.");

    mocks.session = { ...mocks.session, autoLockMinutes: 0, lockOnHide: false };
    await render(<DashboardView />);
    const enabled = container.querySelectorAll<HTMLButtonElement>('button[role="switch"]')[1];
    expect(enabled.disabled).toBe(false);
    await act(async () => enabled.click());
    expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain("Stay unlocked after a restart?");
  });

  it("shows pinned apps above Your vault and leaves them out of the grid", async () => {
    mocks.state = vaultState(
      { documents: [doc("d1", { title: "PAN" })] },
      { preferences: { maskByDefault: false, pinnedModules: ["/money", "/documents", "/unknown"] } } as unknown as Partial<VaultState>
    );
    await render(<DashboardView />);

    const sections = [...container.querySelectorAll("section")];
    const pinned = sections.find((section) => section.querySelector("h2")?.textContent === "Pinned")!;
    const grid = sections.find((section) => section.querySelector("h2")?.textContent === "Your vault")!;
    expect(pinned.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect([...pinned.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/money", "/documents"]);
    const gridHrefs = [...grid.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(gridHrefs).not.toContain("/money");
    expect(gridHrefs).not.toContain("/documents");
    expect(gridHrefs).toContain("/passwords");
  });

  it("prompts to pin when nothing is pinned and saves picks up to three", async () => {
    const setPreference = vi.fn();
    mocks.state = vaultState({ documents: [doc("d1", { title: "PAN" })] }, { actions: { setPreference } } as unknown as Partial<VaultState>);
    await render(<DashboardView />);

    expect(container.textContent).toContain("Pin up to 3 apps you use most");
    await act(async () => buttonByText(container, "Edit pins").click());
    const dialog = document.querySelector('[role="dialog"]')!;
    const toggle = (label: string) => [...dialog.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")].find((button) => button.textContent?.trim() === label)!;

    for (const label of ["Notes", "Passwords", "Vehicles"]) await act(async () => toggle(label).click());
    expect(toggle("Notes").getAttribute("aria-pressed")).toBe("true");
    expect(toggle("Money").disabled).toBe(true);
    expect(dialog.textContent).toContain("You can pin up to 3");

    await act(async () => toggle("Passwords").click());
    expect(toggle("Money").disabled).toBe(false);
    await act(async () => toggle("Money").click());

    await act(async () => buttonByText(dialog, "Save pins").click());
    expect(setPreference).toHaveBeenCalledWith("pinnedModules", ["/notes", "/vehicle", "/money"]);
  });

  it("shows the state of each quick action and warns about an old backup", async () => {
    mocks.state = vaultState({ documents: [doc("d1")] }, { preferences: { maskByDefault: false, lastBackupAt: "2026-10-13T09:00:00Z" } } as unknown as Partial<VaultState>);
    await render(<DashboardView />);
    const actions = [...container.querySelectorAll("section")].find((section) => section.querySelector("h2")?.textContent === "Quick actions")!;
    expect(actions.textContent).toContain("Last backup 13-10-2026");
    expect(actions.querySelector(".text-warning")?.textContent).toContain("Last backup");
    expect(actions.textContent).toContain("Off. Also turns off auto-lock.");
  });

  it("has no second eye button in the Home header", async () => {
    mocks.state = vaultState({ bankAccounts: [account("a1", { balance: 1000 })] });
    await render(<DashboardView />);
    expect(container.querySelector("header button")).toBeNull();
  });

  it("guides a nearly empty vault, ticks real progress and can be dismissed", async () => {
    const setPreference = vi.fn();
    const actions = { setPreference } as unknown as VaultState;
    mocks.state = vaultState({ documents: [doc("d1")] }, { actions } as unknown as Partial<VaultState>);
    await render(<DashboardView />);
    const setup = () => [...container.querySelectorAll("section")].find((section) => section.querySelector("h2")?.textContent === "Set up your vault");
    expect(setup()!.textContent).toContain("1 of 5 done");
    expect(setup()!.textContent).toContain("Add an ID document, done");
    await act(async () => (setup()!.querySelector('[aria-label="Dismiss setup checklist"]') as HTMLElement).click());
    expect(setPreference).toHaveBeenCalledWith("setupDismissed", true);

    mocks.state = vaultState({ documents: [doc("d1")] }, { preferences: { maskByDefault: false, setupDismissed: true } } as unknown as Partial<VaultState>);
    await render(<DashboardView />);
    expect(setup()).toBeUndefined();

    mocks.state = vaultState({ documents: ["1", "2", "3", "4", "5"].map((id) => doc(id)) });
    await render(<DashboardView />);
    expect(setup()).toBeUndefined();
  });

  it("shows the empty state with an add action when the vault is empty", async () => {
    mocks.state = vaultState();
    await render(<DashboardView />);
    expect(container.textContent).toContain("Nothing stored yet");
    expect(container.textContent).not.toContain("Overview");
    expect(buttonByText(container, "Add item")).toBeDefined();
  });
});

describe("ProfileFieldRow", () => {
  it("validates a date of birth, focuses the field and saves a valid value", async () => {
    const onSave = vi.fn();
    await render(
      <ProfileFieldRow
        label="Date of birth"
        value=""
        icon={<span />}
        type="date"
        optional
        hint="Can't be in the future."
        validate={(value) => validateDateOfBirth(value)}
        display={(value) => `shown ${value}`}
        onSave={onSave}
      />
    );
    await act(async () => (container.querySelector('[aria-label="Add date of birth"]') as HTMLElement).click());
    const input = container.querySelector("input")!;
    expect(input.placeholder).toBe("dd-mm-yyyy");
    expect(input.getAttribute("aria-required")).toBeNull();
    expect(input.getAttribute("aria-describedby")).toBe(`${input.id}-hint`);
    expect(container.querySelector("form")!.noValidate).toBe(true);

    await typeInto(input, "01-01-2030");
    await act(async () => buttonByText(container, "Save changes").click());
    expect(onSave).not.toHaveBeenCalled();
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(`${input.id}-error`)?.textContent).toBe("The date of birth can't be in the future");
    expect(document.activeElement).toBe(input);

    await typeInto(input, "14051990");
    await act(async () => buttonByText(container, "Save changes").click());
    expect(onSave).toHaveBeenCalledWith("1990-05-14");
  });

  it("requires non-optional fields and lets optional ones be cleared", async () => {
    const onName = vi.fn();
    await render(<ProfileFieldRow label="Full name" value="Asha" icon={<span />} onSave={onName} />);
    await act(async () => (container.querySelector('[aria-label="Edit full name"]') as HTMLElement).click());
    const input = container.querySelector("input")!;
    expect(input.getAttribute("aria-required")).toBe("true");
    await typeInto(input, "   ");
    await act(async () => buttonByText(container, "Save changes").click());
    expect(onName).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Enter your full name");

    const onCity = vi.fn();
    await render(<ProfileFieldRow key="city" label="City" value="Pune" icon={<span />} optional onSave={onCity} />);
    await act(async () => (container.querySelector('[aria-label="Edit city"]') as HTMLElement).click());
    await typeInto(container.querySelector("input")!, "");
    await act(async () => buttonByText(container, "Save changes").click());
    expect(onCity).toHaveBeenCalledWith("");
  });
});
