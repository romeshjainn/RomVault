// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateVaultKey } from "@/lib/crypto/keys";
import { createFakeEngine, createFakeServices, encryptedRow, USER_ID } from "../store/fake-engine";
import { account, contact, credential } from "../relations/fixtures";

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), toastMock) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined, prefetch: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/vault/session-provider", () => ({
  useVaultSession: () => ({ status: "unlocked", userId: USER_ID, getVaultKey: () => null, lock: () => undefined, onLock: () => () => undefined }),
}));

const { VaultStoreProvider } = await import("@/lib/vault-store");
const { PasswordsView } = await import("@/components/passwords/passwords-view");
const { ContactsView } = await import("@/components/contacts/contacts-view");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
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
});

async function mount(rows: Awaited<ReturnType<typeof encryptedRow>>[], view: React.ReactNode, key: CryptoKey) {
  const engine = createFakeEngine(rows);
  const deps = { userId: USER_ID, getVaultKey: () => key, createEngine: () => engine, createServices: () => createFakeServices() };
  await act(async () => {
    root.render(<VaultStoreProvider deps={deps}>{view}</VaultStoreProvider>);
  });
  await act(async () => {
    await vi.waitFor(() => expect(engine.syncCalls).toBe(1));
  });
}

describe("PasswordsView", () => {
  it("opens a deep-linked login once the vault has loaded, with a safe website link and related items", async () => {
    const key = await generateVaultKey();
    const rows = [
      await encryptedRow(key, "contacts", contact("ct1", { value: "me@example.com", label: "Personal" })),
      await encryptedRow(key, "credentials", credential("pw1", { name: "Netflix", url: "https://netflix.com", contactId: "ct1", username: "me@example.com" })),
    ];
    await mount(rows, <PasswordsView initialId="pw1" />, key);

    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain("Netflix");
    const open = [...(dialog?.querySelectorAll<HTMLAnchorElement>("a") ?? [])].find((a) => a.textContent?.includes("Open login page"));
    expect(open?.getAttribute("href")).toBe("https://netflix.com");
    expect(open?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(open?.getAttribute("target")).toBe("_blank");
    expect(dialog?.textContent).toContain("Related");
    expect(dialog?.querySelector('a[href="/emails-mobile?id=ct1"]')).not.toBeNull();
  });

  it("shows two-factor status and every recovery contact without opening a section", async () => {
    const key = await generateVaultKey();
    const rows = [
      await encryptedRow(key, "contacts", contact("ct1", { value: "me@example.com", label: "Personal" })),
      await encryptedRow(key, "contacts", contact("ct2", { kind: "phone", value: "+91 98765 43210", label: "Jio" })),
      await encryptedRow(
        key,
        "credentials",
        credential("pw1", { name: "Bank", recoveryContactId: "ct1", recoveryContactIds: ["ct2"], twoFactor: true, twoFactorMethod: "contact", twoFactorContactId: "ct2" })
      ),
    ];
    await mount(rows, <PasswordsView initialId="pw1" />, key);
    const text = document.querySelector('[role="dialog"]')?.textContent ?? "";
    expect(text).toContain("On — codes go to +91 98765 43210");
    expect(text).toContain("Recovery email · Personal");
    expect(text).toContain("Recovery phone · Jio");
    expect(text).toContain("me@example.com");
  });

  it("never links an unsafe stored url and explains why", async () => {
    const key = await generateVaultKey();
    const rows = [await encryptedRow(key, "credentials", credential("pw1", { name: "Legacy", url: "https://javascript:alert(1)" }))];
    await mount(rows, <PasswordsView initialId="pw1" />, key);
    const dialog = document.querySelector('[role="dialog"]')!;
    expect([...dialog.querySelectorAll("a")].some((a) => a.getAttribute("href")?.includes("javascript"))).toBe(false);
    expect(dialog.textContent).toContain("can't be opened safely");
  });

  it("shows weak, reused and old warnings with the other login named", async () => {
    const key = await generateVaultKey();
    const rows = [
      await encryptedRow(key, "credentials", credential("pw1", { name: "Shop", password: "password1", passwordChangedAt: "2024-01-01T00:00:00.000Z" })),
      await encryptedRow(key, "credentials", credential("pw2", { name: "Forum", password: "password1" })),
    ];
    await mount(rows, <PasswordsView initialId="pw1" />, key);
    const text = document.querySelector('[role="dialog"]')?.textContent ?? "";
    expect(text).toContain("This password is weak");
    expect(text).toContain("Forum uses the same password");
    expect(text).toContain("This password is old");
    const panel = container.querySelector('[aria-labelledby="password-health-title"]');
    expect(panel?.textContent).toContain("1Older than a year");
    expect(panel?.textContent).toContain("2Weak");
  });

  it("opens a plain add form after an update was started on a saved login", async () => {
    const key = await generateVaultKey();
    const engine = createFakeEngine([await encryptedRow(key, "credentials", credential("pw1", { name: "Netflix", password: "password1" }))]);
    const deps = { userId: USER_ID, getVaultKey: () => key, createEngine: () => engine, createServices: () => createFakeServices() };
    const render = (view: React.ReactNode) => act(async () => root.render(<VaultStoreProvider deps={deps}>{view}</VaultStoreProvider>));
    const generator = () => [...document.querySelectorAll('[role="dialog"] button[aria-expanded]')].find((button) => /generat/i.test(button.textContent ?? ""));
    await render(<PasswordsView initialId="pw1" />);
    await act(async () => {
      await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Update saved password"));
    });
    const update = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((button) => button.textContent?.includes("Update saved password"))!;
    await act(async () => update.click());
    await act(async () => {
      await vi.waitFor(() => expect(generator()?.getAttribute("aria-expanded")).toBe("true"));
    });
    await render(<PasswordsView startAdding />);
    expect(generator()?.getAttribute("aria-expanded")).toBe("false");
  });

  it("filters the list from the password health counters and toggles back to all", async () => {
    const key = await generateVaultKey();
    const rows = [
      await encryptedRow(key, "credentials", credential("pw1", { name: "Shop", password: "password1", passwordChangedAt: "2024-01-01T00:00:00.000Z" })),
      await encryptedRow(key, "credentials", credential("pw2", { name: "Forum", password: "Zx!a7cd9Lm#Q-long", passwordChangedAt: new Date().toISOString() })),
    ];
    await mount(rows, <PasswordsView />, key);
    const counter = (label: string) =>
      [...container.querySelectorAll<HTMLButtonElement>('[aria-label="Show logins with a problem"] button')].find((button) => button.textContent?.includes(label))!;
    expect([...container.querySelectorAll("h2")].map((heading) => heading.textContent)).toContain("Passwords");
    expect(container.textContent).toMatch(/Password health\d+\/100/);
    expect(counter("Reused").disabled).toBe(true);
    await act(async () => counter("Older than a year").click());
    expect(counter("Older than a year").getAttribute("aria-pressed")).toBe("true");
    const headings = () => [...container.querySelectorAll("h3")].map((heading) => heading.textContent);
    expect(headings()[0]).toBe("Older than a year");
    expect(container.textContent).toContain("1 login");
    expect(container.textContent).toContain("Shop");
    expect(container.textContent).not.toContain("Forum");
    await act(async () => counter("Older than a year").click());
    expect(headings()[0]).toBe("All passwords");
    expect(counter("Older than a year").getAttribute("aria-pressed")).toBe("false");
  });
});

describe("ContactsView", () => {
  it("marks the profile's email as primary even when an older flag points elsewhere", async () => {
    const key = await generateVaultKey();
    const rows = [
      await encryptedRow(key, "contacts", contact("ct1", { value: "old@example.com", label: "Aold", primary: true })),
      await encryptedRow(key, "contacts", contact("ct2", { value: "new@example.com", label: "New" })),
      await encryptedRow(key, "profile", { emailId: "ct2" }, { id: "profile" }),
    ];
    await mount(rows, <ContactsView />, key);
    const items = [...container.querySelectorAll("li")].map((li) => li.textContent ?? "");
    expect(items[0]).toContain("new@example.com");
    expect(items[0]).toContain("Primary");
    expect(items[1]).not.toContain("Primary");
  });

  it("lists what uses a contact via the relations index and counts it on the row", async () => {
    const key = await generateVaultKey();
    const rows = [
      await encryptedRow(key, "contacts", contact("ct1", { value: "me@example.com", label: "Personal" })),
      await encryptedRow(key, "credentials", credential("pw1", { name: "Netflix", contactId: "ct1" })),
      await encryptedRow(key, "credentials", credential("pw2", { name: "Gmail", recoveryContactId: "ct1" })),
      await encryptedRow(key, "bankAccounts", account("a1", { emailId: "ct1" })),
    ];
    await mount(rows, <ContactsView initialId="ct1" />, key);
    expect(container.textContent).toContain("Used in 3 items");
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.textContent).toContain("Used in");
    expect(dialog.textContent).toContain("Signs in with this");
    expect(dialog.textContent).toContain("Uses this for recovery");
    expect(dialog.textContent).toContain("Registered on this account");
    const hrefs = [...dialog.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(expect.arrayContaining(["/passwords?id=pw1", "/passwords?id=pw2", "/bank-accounts?id=a1"]));
  });

  it("offers an on-screen checklist of everything to update when an email or number changes", async () => {
    const key = await generateVaultKey();
    const rows = [
      await encryptedRow(key, "contacts", contact("ct1", { kind: "phone", value: "+91 98765 43210", label: "Jio" })),
      await encryptedRow(key, "credentials", credential("pw1", { name: "Netflix", phoneContactId: "ct1" })),
      await encryptedRow(key, "bankAccounts", account("a1", { mobileId: "ct1" })),
      await encryptedRow(key, "profile", { phoneId: "ct1" }, { id: "profile" }),
    ];
    await mount(rows, <ContactsView initialId="ct1" />, key);
    const dialog = document.querySelector('[role="dialog"]')!;
    const trigger = () => [...dialog.querySelectorAll("button")].find((button) => button.textContent?.startsWith("Changing this number?"))!;
    expect(trigger().textContent).toContain("0 of 3 done");
    await act(async () => trigger().click());
    const boxes = [...dialog.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
    expect(boxes).toHaveLength(3);
    const list = boxes[0].closest("ul")!;
    expect([...list.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/settings/profile", "/bank-accounts?id=a1", "/passwords?id=pw1"]);
    await act(async () => boxes[0].click());
    expect(trigger().textContent).toContain("1 of 3 done");
    await act(async () => trigger().click());
    await act(async () => trigger().click());
    expect(dialog.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(true);
  });
});
