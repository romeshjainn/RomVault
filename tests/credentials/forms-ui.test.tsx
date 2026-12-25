// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Contact, Credential } from "@/lib/types";
import { contact, credential } from "../relations/fixtures";

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), toastMock) }));
const vaultMock = vi.hoisted(() => {
  const reveal = vi.fn();
  return { reveal, value: { actions: { reveal } } };
});
vi.mock("@/lib/vault-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/vault-store")>()),
  useVault: () => vaultMock.value,
}));

const { CredentialForm, CREDENTIAL_FORM_ID } = await import("@/components/passwords/credential-form");
const { ContactForm } = await import("@/components/contacts/contact-form");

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

function el<T extends HTMLElement = HTMLInputElement>(selector: string) {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing ${selector}`);
  return found;
}

async function type(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function submit(formId: string) {
  await act(async () => {
    el<HTMLFormElement>(`#${formId}`).requestSubmit();
  });
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
  });
}

const PLACEHOLDER = "•".repeat(12);

function sealedView(item: Credential): Credential {
  return { ...item, password: item.password ? PLACEHOLDER : "" };
}

async function renderCredentialForm(props: { credential?: Credential; contacts?: Contact[]; credentials?: Credential[] } = {}) {
  const onSave = vi.fn();
  const full = props.credential;
  vaultMock.reveal.mockReset();
  vaultMock.reveal.mockResolvedValue(full ?? null);
  await act(async () => {
    root.render(<CredentialForm contacts={props.contacts ?? []} credentials={props.credentials} credential={full && sealedView(full)} onSave={onSave} />);
  });
  return onSave;
}

describe("CredentialForm", () => {
  it("marks required fields, blocks empty submit and focuses the first invalid field", async () => {
    const onSave = await renderCredentialForm();
    expect(el("#credential-name").getAttribute("aria-required")).toBe("true");
    expect(el("#credential-password").getAttribute("aria-required")).toBe("true");
    expect(el("#credential-password").type).toBe("password");

    await submit(CREDENTIAL_FORM_ID);
    expect(onSave).not.toHaveBeenCalled();
    expect(el("#credential-name").getAttribute("aria-invalid")).toBe("true");
    expect(el("#credential-name").getAttribute("aria-describedby")).toContain("credential-name-error");
    expect(el("#credential-password-error").textContent).toMatch(/password/i);
    expect(document.activeElement).toBe(el("#credential-name"));
  });

  it("suggests the name and category from the website without replacing a typed name", async () => {
    const onSave = await renderCredentialForm();
    await type(el("#credential-url"), "https://www.amazon.in/login");
    expect(el("#credential-name").value).toBe("Amazon");
    await type(el("#credential-name"), "My shop");
    await type(el("#credential-url"), "flipkart.com");
    expect(el("#credential-name").value).toBe("My shop");
    await type(el("#credential-password"), "Zq8!mR2#vL9@pW4$");
    await submit(CREDENTIAL_FORM_ID);
    expect(onSave.mock.calls[0][0]).toMatchObject({ name: "My shop", category: "shopping" });
  });

  it("pastes a password from the clipboard", async () => {
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { clipboard: { readText: async () => "Pasted-Pass-1!" } }));
    await renderCredentialForm();
    await act(async () => el<HTMLButtonElement>('[aria-label="Paste password"]').click());
    expect(el("#credential-password").value).toBe("Pasted-Pass-1!");
    vi.unstubAllGlobals();
  });

  it("rejects unsafe website links and focuses the field", async () => {
    const onSave = await renderCredentialForm();
    await type(el("#credential-name"), "Bank");
    await type(el("#credential-url"), "javascript:alert(1)");
    await type(el("#credential-password"), "Zq8!mR2#vL9@pW4$");
    await submit(CREDENTIAL_FORM_ID);
    expect(onSave).not.toHaveBeenCalled();
    expect(el("#credential-url-error").textContent).toMatch(/http/);
    expect(document.activeElement).toBe(el("#credential-url"));
  });

  it("saves a normalized url, links the sign-in contact by normalized value and keeps hidden fields", async () => {
    const phone = contact("ct-phone", { kind: "phone", value: "+91 98765 43210", label: "Jio" });
    const recovery = contact("ct-mail", { value: "me@example.com" });
    const existing = credential("pw1", {
      name: "Old",
      username: "",
      recoveryContactId: "ct-mail",
      links: [{ collection: "notes", id: "n1" }],
      lastUsedAt: "2026-11-20T00:00:00.000Z",
    });
    const onSave = await renderCredentialForm({ credential: existing, contacts: [phone, recovery] });
    await type(el("#credential-name"), "  Paytm ");
    await type(el("#credential-url"), "paytm.com");
    await type(el("#credential-username"), "09876543210");
    expect(document.body.textContent).toContain("Linked to your Jio number");
    expect(document.body.textContent).toContain("Saved as https://paytm.com");
    await submit(CREDENTIAL_FORM_ID);

    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0][0] as Credential;
    expect(saved).toMatchObject({
      id: "pw1",
      name: "Paytm",
      url: "https://paytm.com",
      username: "09876543210",
      contactId: "ct-phone",
      recoveryContactIds: ["ct-mail"],
      links: [{ collection: "notes", id: "n1" }],
      lastUsedAt: "2026-11-20T00:00:00.000Z",
      passwordChangedAt: existing.passwordChangedAt,
    });
    expect(saved.recoveryContactId).toBeUndefined();
  });

  it("warns about reuse while typing and updates passwordChangedAt when the password changes", async () => {
    const other = credential("pw2", { name: "Amazon", password: "Same-Pass-9!x" });
    const mine = credential("pw1", { name: "Flipkart", password: "Unique-Pass-1!" });
    const onSave = await renderCredentialForm({ credential: mine, credentials: [mine, other] });
    expect(document.getElementById("credential-password-reuse")).toBeNull();
    await type(el("#credential-password"), "Same-Pass-9!x");
    expect(el("#credential-password-reuse").textContent).toContain("Same password as Amazon");
    expect(el("#credential-password").getAttribute("aria-describedby")).toContain("credential-password-reuse");
    await submit(CREDENTIAL_FORM_ID);
    const saved = onSave.mock.calls[0][0] as Credential;
    expect(saved.passwordChangedAt).not.toBe(mine.passwordChangedAt);
  });

  it("reveals the password with a labelled toggle", async () => {
    await renderCredentialForm();
    const toggle = el<HTMLButtonElement>('[aria-label="Show password"]');
    await act(async () => toggle.click());
    expect(el("#credential-password").type).toBe("text");
    expect(el('[aria-label="Hide password"]').getAttribute("aria-pressed")).toBe("true");
  });

  it("opens the saved password only when editing and keeps it when untouched", async () => {
    const existing = credential("pw1");
    const onSave = await renderCredentialForm({ credential: existing });
    expect(vaultMock.reveal).toHaveBeenCalledWith("credentials", "pw1");
    expect(el("#credential-password").value).toBe(existing.password);
    expect(el("#credential-password").disabled).toBe(false);
    await submit(CREDENTIAL_FORM_ID);
    const saved = onSave.mock.calls[0][0] as Credential;
    expect(saved.password).toBe(existing.password);
    expect(saved.passwordChangedAt).toBe(existing.passwordChangedAt);
  });

  it("stays usable when the saved password can't be opened and keeps the placeholder on save", async () => {
    const existing = credential("pw1");
    vaultMock.reveal.mockReset();
    vaultMock.reveal.mockRejectedValue(new Error("locked"));
    const onSave = vi.fn();
    await act(async () => {
      root.render(<CredentialForm contacts={[]} credential={sealedView(existing)} onSave={onSave} />);
    });
    expect(toastMock.error).toHaveBeenCalled();
    expect(el("#credential-password").disabled).toBe(false);
    expect(el("#credential-password").value).toBe(PLACEHOLDER);
    await submit(CREDENTIAL_FORM_ID);
    const saved = onSave.mock.calls[0][0] as Credential;
    expect(saved.password).toBe(PLACEHOLDER);
    expect(saved.passwordChangedAt).toBe(existing.passwordChangedAt);
  });

  it("replaces the placeholder instead of appending to it when typing a new password", async () => {
    const existing = credential("pw1");
    vaultMock.reveal.mockReset();
    vaultMock.reveal.mockResolvedValue(null);
    const onSave = vi.fn();
    await act(async () => {
      root.render(<CredentialForm contacts={[]} credential={sealedView(existing)} onSave={onSave} />);
    });
    await type(el("#credential-password"), `${PLACEHOLDER}N`);
    expect(el("#credential-password").value).toBe("N");
    await type(el("#credential-password"), "New-Pass-77!");
    await submit(CREDENTIAL_FORM_ID);
    const saved = onSave.mock.calls[0][0] as Credential;
    expect(saved.password).toBe("New-Pass-77!");
    expect(saved.passwordChangedAt).not.toBe(existing.passwordChangedAt);
  });

  it("groups the fields under Sign-in, Recovery and 2FA and Organise", async () => {
    await act(async () => root.render(<CredentialForm contacts={[]} onSave={() => undefined} />));
    const sections = [...document.querySelectorAll<HTMLElement>(`#${CREDENTIAL_FORM_ID} > section`)];
    expect(sections.map((section) => section.querySelector("h3")?.textContent)).toEqual(["Sign-in", "Recovery and 2FA", "Organise"]);
    expect(sections[0].querySelector("#credential-password")).not.toBeNull();
    expect(sections[1].querySelector("#credential-two-factor")).not.toBeNull();
    expect(sections[2].querySelector("#credential-notes")).not.toBeNull();
  });

  it("shows every field in one flow without a More details section", async () => {
    await renderCredentialForm({ contacts: [contact("ct-mail", { value: "me@example.com" })] });
    expect(document.body.textContent).not.toContain("More details");
    for (const id of ["credential-url", "credential-name", "credential-username", "credential-password", "credential-two-factor", "credential-category", "credential-favorite", "credential-notes", "credential-custom-fields"]) {
      expect(document.getElementById(id)).not.toBeNull();
    }
    expect(el('[role="group"][aria-labelledby="credential-contacts-label"]').textContent).toContain("Add contact");
  });

  it("reveals where two-factor codes go only when two-factor is on and saves it", async () => {
    const onSave = await renderCredentialForm({ contacts: [contact("ct-mail", { value: "me@example.com" })] });
    expect(document.getElementById("credential-two-factor-target")).toBeNull();
    await act(async () => el<HTMLButtonElement>("#credential-two-factor").click());
    expect(el("#credential-two-factor-target")).not.toBeNull();
    await type(el("#credential-name"), "Bank");
    await type(el("#credential-password"), "Zq8!mR2#vL9@pW4$");
    await submit(CREDENTIAL_FORM_ID);
    expect(onSave.mock.calls[0][0]).toMatchObject({ twoFactor: true });
  });

  it("keeps a saved two-factor contact and merges legacy recovery with picked recovery contacts", async () => {
    const mail = contact("ct-mail", { value: "me@example.com" });
    const phone = contact("ct-phone", { kind: "phone", value: "+91 98765 43210", label: "Jio" });
    const existing = credential("pw1", { recoveryContactId: "ct-mail", twoFactor: true, twoFactorMethod: "contact", twoFactorContactId: "ct-phone" });
    const onSave = await renderCredentialForm({ credential: existing, contacts: [mail, phone] });
    expect(el("#credential-two-factor-target")).not.toBeNull();
    const recovery = el('[role="group"][aria-labelledby="credential-contacts-label"]');
    expect(recovery.textContent).toContain("me@example.com");
    const add = [...recovery.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "Add contact");
    await act(async () => add?.click());
    expect(recovery.querySelectorAll('[aria-label^="Contact "]').length).toBe(2);
    await submit(CREDENTIAL_FORM_ID);
    const saved = onSave.mock.calls[0][0] as Credential;
    expect(saved).toMatchObject({ recoveryContactIds: ["ct-mail"], twoFactor: true, twoFactorMethod: "contact", twoFactorContactId: "ct-phone" });
    expect(saved.recoveryContactId).toBeUndefined();
  });

  it("reads a legacy sign-in contact as the linked mobile and keeps linked emails", async () => {
    const mail = contact("ct-mail", { value: "me@example.com" });
    const phone = contact("ct-phone", { kind: "phone", value: "+91 98765 43210", label: "Jio" });
    const existing = credential("pw1", { username: "+91 98765 43210", contactId: "ct-phone", emailContactIds: ["ct-mail"] });
    const onSave = await renderCredentialForm({ credential: existing, contacts: [mail, phone] });
    expect(el('[role="group"][aria-labelledby="credential-contacts-label"]').textContent).toContain("me@example.com");
    expect(el('[role="group"][aria-labelledby="credential-contacts-label"]').textContent).toContain("+91 98765 43210");
    await submit(CREDENTIAL_FORM_ID);
    expect(onSave.mock.calls[0][0]).toMatchObject({ emailContactIds: ["ct-mail"], phoneContactId: "ct-phone" });
  });

  it("suggests the primary number without linking it until tapped", async () => {
    const phone = contact("ct-phone", { kind: "phone", value: "+91 98765 43210", label: "Jio", primary: true });
    const onSave = await renderCredentialForm({ contacts: [phone] });
    await type(el("#credential-name"), "Bank");
    await type(el("#credential-password"), "Zq8!mR2#vL9@pW4$");
    await submit(CREDENTIAL_FORM_ID);
    expect(onSave.mock.calls[0][0]).toMatchObject({ phoneContactId: null, emailContactIds: [] });
    const chip = [...document.querySelectorAll("button")].find((button) => button.textContent === phone.value);
    await act(async () => chip?.click());
    await submit(CREDENTIAL_FORM_ID);
    expect(onSave.mock.calls[1][0]).toMatchObject({ phoneContactId: "ct-phone" });
  });

  it("keeps a login without a number when it was saved without one", async () => {
    const phone = contact("ct-phone", { kind: "phone", value: "+91 98765 43210", label: "Jio", primary: true });
    const onSave = await renderCredentialForm({ credential: credential("pw1", { phoneContactId: null }), contacts: [phone] });
    await submit(CREDENTIAL_FORM_ID);
    expect(onSave.mock.calls[0][0]).toMatchObject({ phoneContactId: null });
  });

  it("focuses an invalid custom field", async () => {
    const existing = credential("pw1", { customFields: [{ id: "f1", label: "", value: "orphan" }] });
    const onSave = await renderCredentialForm({ credential: existing });
    await submit(CREDENTIAL_FORM_ID);
    expect(onSave).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Custom field 1: Add a label for this field");
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Custom field 1 name");
  });
});

async function renderContactForm(props: { contact?: Contact; contacts?: Contact[]; defaultKind?: Contact["kind"] } = {}) {
  const onSubmit = vi.fn();
  await act(async () => {
    root.render(
      <ContactForm
        open
        onOpenChange={() => undefined}
        contact={props.contact}
        contacts={props.contacts ?? []}
        defaultKind={props.defaultKind}
        onSubmit={onSubmit}
      />
    );
  });
  return onSubmit;
}

describe("ContactForm", () => {
  it("uses phone input attributes and validates Indian mobile numbers", async () => {
    const onSubmit = await renderContactForm({ defaultKind: "phone" });
    const input = el("#contact-value");
    expect(input.type).toBe("tel");
    expect(input.inputMode).toBe("tel");
    expect(input.getAttribute("autocomplete")).toBe("tel");
    await type(input, "12345");
    await type(el("#contact-label"), "Personal");
    await submit("contact-form");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(el("#contact-value-error").textContent).toMatch(/10-digit/);
    expect(document.activeElement).toBe(el("#contact-value"));

    await type(el("#contact-value"), "098765 43210");
    await submit("contact-form");
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ kind: "phone", value: "+91 98765 43210", label: "Personal", primary: true });
  });

  it("uses email attributes, lowercases, suggests a label and defaults primary off when one exists", async () => {
    const existing = contact("c1", { value: "work@example.com", primary: true, label: "Work" });
    const onSubmit = await renderContactForm({ contacts: [existing] });
    const input = el("#contact-value");
    expect(input.type).toBe("email");
    expect(input.inputMode).toBe("email");
    await type(input, " Me@Example.COM ");
    expect(el("#contact-label").placeholder).toBe("Example");
    await submit("contact-form");
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ value: "me@example.com", label: "Example" });
    expect(onSubmit.mock.calls[0][0].primary).toBeUndefined();
  });

  it("keeps a typed label", async () => {
    const onSubmit = await renderContactForm({ contacts: [] });
    await type(el("#contact-value"), "asha@gmail.com");
    await type(el("#contact-label"), "Old school");
    await submit("contact-form");
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ label: "Old school" });
  });

  it("warns about duplicates across formats", async () => {
    const existing = contact("c1", { kind: "phone", value: "9876543210", label: "Jio" });
    await renderContactForm({ contacts: [existing], defaultKind: "phone" });
    await type(el("#contact-value"), "+91 98765 43210");
    expect(el("#contact-value-duplicate").textContent).toContain("Already saved as “Jio”");
  });
});
