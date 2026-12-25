// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateVaultKey } from "@/lib/crypto/keys";
import type { NoteItem } from "@/lib/types";
import { createFakeEngine, createFakeServices, encryptedRow, USER_ID, type FakeEngine } from "../store/fake-engine";

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), toastMock) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/notes",
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined, prefetch: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/vault/session-provider", () => ({
  useVaultSession: () => ({ status: "unlocked", userId: USER_ID, getVaultKey: () => null, lock: () => undefined, onLock: () => () => undefined }),
}));

const { VaultStoreProvider } = await import("@/lib/vault-store");
const { NotesView } = await import("@/components/notes/notes-view");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let key: CryptoKey;

const note = (id: string, extra: Partial<NoteItem> = {}): NoteItem => ({
  id,
  type: "note",
  title: "Note",
  tags: [],
  pinned: false,
  createdAt: "2026-11-01T10:00:00.000Z",
  updatedAt: "2026-11-01T10:00:00.000Z",
  ...extra,
});

beforeEach(async () => {
  toastMock.success.mockReset();
  toastMock.error.mockReset();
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
  window.HTMLElement.prototype.hasPointerCapture ??= () => false;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  key = await generateVaultKey();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  document.body.innerHTML = "";
});

async function mount(notes: NoteItem[], props: { initialId?: string } = {}) {
  const engine = createFakeEngine(await Promise.all(notes.map((item) => encryptedRow(key, "notes", item))));
  const deps = { userId: USER_ID, getVaultKey: () => key, createEngine: () => engine, createServices: () => createFakeServices() };
  await act(async () => {
    root.render(
      <VaultStoreProvider deps={deps}>
        <NotesView {...props} />
      </VaultStoreProvider>
    );
  });
  await act(async () => {
    await vi.waitFor(() => expect(engine.syncCalls).toBe(1));
  });
  return engine;
}

function buttonByText(scope: ParentNode, text: string) {
  const match = [...scope.querySelectorAll("button")].find((button) => button.textContent?.trim() === text);
  if (!match) throw new Error(`No button "${text}"`);
  return match;
}

async function click(element: Element | null) {
  if (!element) throw new Error("Missing element");
  await act(async () => {
    (element as HTMLElement).click();
  });
}

async function type(element: Element | null, value: string) {
  if (!element) throw new Error("Missing field");
  const proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function wait(ms: number) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

const dialog = () => document.querySelector('[role="dialog"]') as HTMLElement;
const cardTitles = () => [...container.querySelectorAll("article h3")].map((h) => h.textContent);

async function remoteUpdate(engine: FakeEngine, item: NoteItem) {
  const row = await encryptedRow(key, "notes", item);
  await act(async () => {
    engine.emitRemote([{ ...row, revision: 5 }]);
  });
  await act(async () => {
    await vi.waitFor(() => expect(cardTitles()).toContain(item.title));
  });
}

describe("NotesView editor", () => {
  it("validates a new note, focuses the first problem and saves on explicit submit", async () => {
    await mount([]);
    await click(buttonByText(container, "New note"));
    expect(dialog().textContent).toContain("New note");

    await click(buttonByText(dialog(), "Add note"));
    expect(dialog().textContent).toContain("Add a title, some text or a checklist item");
    await wait(10);
    expect(document.activeElement?.id).toBe("note-field-title");
    expect(document.getElementById("note-field-title")?.getAttribute("aria-invalid")).toBe("true");

    await type(document.getElementById("note-field-title"), "Gate code");
    await click(buttonByText(dialog(), "Add note"));
    expect(toastMock.success).toHaveBeenCalledWith("Note added", expect.anything());
    expect(cardTitles()).toEqual(["Gate code"]);
  });

  it("rejects unsafe bookmark links", async () => {
    await mount([]);
    await click(buttonByText(container, "New note"));
    await click(buttonByText(dialog(), "Link"));
    await type(document.getElementById("note-field-url"), "javascript:alert(1)");
    await click(buttonByText(dialog(), "Add link"));
    expect(dialog().textContent).toContain("Only http:// and https:// links are allowed");
    expect(cardTitles()).toEqual([]);

    await type(document.getElementById("note-field-url"), "incometax.gov.in/iec");
    await click(buttonByText(dialog(), "Add link"));
    expect(cardTitles()).toEqual(["incometax.gov.in"]);
  });

  it("guards unsaved new notes on close", async () => {
    await mount([]);
    await click(buttonByText(container, "New note"));
    await type(document.getElementById("note-field-content"), "Half a thought");
    await click(buttonByText(dialog(), "Cancel"));
    const alert = document.querySelector('[role="alertdialog"]') as HTMLElement;
    expect(alert.textContent).toContain("Discard this note?");
    await click(buttonByText(alert, "Discard"));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(cardTitles()).toEqual([]);
  });

  it("autosaves edits of an existing note and shows the save status", async () => {
    const engine = await mount([note("n1", { title: "Branch visit" })], { initialId: "n1" });
    await click(buttonByText(dialog(), "Edit"));
    expect(dialog().textContent).toContain("Changes save automatically");

    const before = engine.enqueued.length;
    await type(document.getElementById("note-field-title"), "Branch visit Tuesday");
    expect(dialog().textContent).toContain("Saving…");
    await wait(1000);
    expect(dialog().textContent).toContain("Saved");
    expect(engine.enqueued.length).toBe(before + 1);
    expect(cardTitles()).toEqual(["Branch visit Tuesday"]);

    await click(buttonByText(dialog(), "Done"));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(toastMock.success).toHaveBeenCalledWith("Note saved");
  });

  it("keeps the draft and pauses autosave when the note changes on another device", async () => {
    const original = note("n1", { title: "Branch visit" });
    const engine = await mount([original], { initialId: "n1" });
    await click(buttonByText(dialog(), "Edit"));

    await type(document.getElementById("note-field-title"), "My local title");
    await remoteUpdate(engine, { ...original, title: "Changed on phone", updatedAt: "2026-11-20T10:00:00.000Z" });

    expect(dialog().textContent).toContain("Changed on another device");
    expect((document.getElementById("note-field-title") as HTMLInputElement).value).toBe("My local title");
    await wait(1000);
    expect(cardTitles()).toEqual(["Changed on phone"]);

    await click(buttonByText(dialog(), "Close"));
    expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain("changed on another device");
    await click(buttonByText(document.querySelector('[role="alertdialog"]')!, "Cancel"));

    await click(buttonByText(dialog(), "Keep my version"));
    expect(cardTitles()).toEqual(["My local title"]);
    expect(dialog().textContent).not.toContain("Changed on another device");
  });

  it("silently adopts remote changes when there are no local edits", async () => {
    const original = note("n1", { title: "Branch visit" });
    const engine = await mount([original], { initialId: "n1" });
    await click(buttonByText(dialog(), "Edit"));
    await remoteUpdate(engine, { ...original, title: "Updated elsewhere", updatedAt: "2026-11-20T10:00:00.000Z" });
    expect((document.getElementById("note-field-title") as HTMLInputElement).value).toBe("Updated elsewhere");
    expect(dialog().textContent).not.toContain("Changed on another device");
  });

  it("offers to save a draft as a new note when the note was deleted elsewhere", async () => {
    const original = note("n1", { title: "Branch visit" });
    const engine = await mount([original], { initialId: "n1" });
    await click(buttonByText(dialog(), "Edit"));
    await type(document.getElementById("note-field-title"), "Keep this");
    const row = await encryptedRow(key, "notes", original);
    await act(async () => {
      engine.emitRemote([{ ...row, envelope: null, deleted: true, revision: 6 }]);
    });
    await act(async () => {
      await vi.waitFor(() => expect(cardTitles()).toEqual([]));
    });
    expect(dialog().textContent).toContain("Deleted on another device");
    await click(buttonByText(dialog(), "Save as new note"));
    expect(cardTitles()).toEqual(["Keep this"]);
  });
});

describe("checklist reorder", () => {
  it("moves items with the arrow buttons and saves the new order", async () => {
    await mount([note("n1", { title: "Trip", checklist: [{ id: "a", text: "Tickets", done: false }, { id: "b", text: "Hotel", done: false }] })], { initialId: "n1" });
    await click(buttonByText(dialog(), "Edit"));
    await click(buttonByText(dialog(), "Reorder"));
    expect((dialog().querySelector('[aria-label="Move Tickets up"]') as HTMLButtonElement).disabled).toBe(true);
    await click(dialog().querySelector('[aria-label="Move Hotel up"]'));
    expect([...dialog().querySelectorAll<HTMLInputElement>("input[data-checklist-text]")].map((input) => input.value)).toEqual(["Hotel", "Tickets"]);
    expect(dialog().textContent).toContain("Hotel moved to position 1 of 2");
    await wait(1000);
    expect([...container.querySelectorAll('article [role="checkbox"]')].map((box) => box.textContent)).toEqual(["Hotel", "Tickets"]);
  });
});

describe("filters in the address", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("restores filters from the address and keeps it up to date", async () => {
    window.history.replaceState(null, "", "/notes#tag=tax");
    await mount([note("n1", { title: "Receipts", tags: ["tax"] }), note("n2", { title: "Gate code", pinned: true })]);
    expect(cardTitles()).toEqual(["Receipts"]);
    expect(window.location.hash).toBe("#tag=tax");
    expect(container.querySelector('[aria-controls="notes-filter-panel"]')!.textContent).toContain("1 on");

    await click(container.querySelector('[aria-label="Remove tag filter tax"]'));
    expect(window.location.hash).toBe("");
    await click([...container.querySelectorAll('[role="radio"]')].find((el) => el.textContent?.startsWith("Pinned"))!);
    expect(window.location.hash).toBe("#view=pinned");
    expect(window.location.search).toBe("");
  });
});

describe("NotesView list", () => {
  it("toggles checklist items from the list and finds notes by checklist text", async () => {
    await mount([
      note("n1", { title: "Groceries", checklist: [{ id: "k1", text: "Basmati rice", done: false }] }),
      note("n2", { title: "Gate code" }),
    ]);
    const box = container.querySelector('article [role="checkbox"]') as HTMLElement;
    expect(box.getAttribute("aria-checked")).toBe("false");
    await click(box);
    expect((container.querySelector('article [role="checkbox"]') as HTMLElement).getAttribute("aria-checked")).toBe("true");
    expect(container.textContent).toContain("1/1 done");

    await type(container.querySelector('input[type="search"]'), "basmati");
    expect(cardTitles()).toEqual(["Groceries"]);
    await type(container.querySelector('input[type="search"]'), "nothing-here");
    expect(container.textContent).toContain("Nothing matches “nothing-here”");
    await click(buttonByText(container, "Clear search and filters"));
    expect(cardTitles()).toHaveLength(2);
  });

  it("keeps the grid order when a checklist item is ticked and re-sorts once the search changes", async () => {
    await mount([
      note("n1", { title: "Groceries", checklist: [{ id: "k1", text: "Rice", done: false }] }),
      note("n2", { title: "Gate code", updatedAt: "2026-11-02T10:00:00.000Z" }),
    ]);
    expect(cardTitles()).toEqual(["Gate code", "Groceries"]);
    await click(container.querySelector('article [role="checkbox"]'));
    expect(container.textContent).toContain("1/1 done");
    expect(cardTitles()).toEqual(["Gate code", "Groceries"]);
    await type(container.querySelector('input[type="search"]'), "g");
    expect(cardTitles()).toEqual(["Groceries", "Gate code"]);
  });

  it("shows what quick capture inherits from the filter and lets it be removed", async () => {
    await mount([note("n1", { title: "Receipts", tags: ["tax"] })]);
    await click(buttonByText(container, "#tax"));
    await type(document.getElementById("quick-capture"), "Tagged");
    await click(buttonByText(container, "Save"));
    expect(cardTitles()).toEqual(["Tagged", "Receipts"]);

    await click(container.querySelector('[aria-label="Don\'t add #tax"]'));
    await type(document.getElementById("quick-capture"), "Untagged");
    await click(buttonByText(container, "Save"));
    expect(cardTitles()).toEqual(["Tagged", "Receipts"]);
    expect(container.querySelector('[aria-label="Don\'t add #tax"]')).not.toBeNull();
  });

  it("shows designed empty states per view and restores archived notes with undo", async () => {
    await mount([note("n1", { title: "Old lease", archived: true }), note("n2", { title: "Gate code" })]);
    expect(cardTitles()).toEqual(["Gate code"]);

    await click([...container.querySelectorAll('[role="radio"]')].find((el) => el.textContent?.startsWith("Pinned"))!);
    expect(container.textContent).toContain("Nothing pinned yet");
    await click(buttonByText(container, "Show all notes"));

    await click(container.querySelector('[aria-controls="notes-filter-panel"]'));
    const archived = [...container.querySelectorAll("#notes-filter-panel button")].find((el) => el.textContent?.startsWith("Archived"))!;
    await click(archived);
    expect(cardTitles()).toEqual(["Old lease"]);
    await click(container.querySelector('[aria-label="Restore Old lease"]'));
    expect(container.textContent).toContain("The archive is empty");
    const [message, options] = toastMock.success.mock.calls.at(-1) as [string, { action: { onClick: () => void } }];
    expect(message).toBe("“Old lease” restored");
    await act(async () => options.action.onClick());
    expect(cardTitles()).toEqual(["Old lease"]);
  });

  it("toggles favorites and lists them in the Favorites view", async () => {
    await mount([note("n1", { title: "Gate code" })]);
    await click(container.querySelector('[aria-label="Add Gate code to favorites"]'));
    expect(toastMock.success).toHaveBeenCalledWith("Added to favorites");
    const favorites = [...container.querySelectorAll('[role="radio"]')].find((el) => el.textContent?.startsWith("Favorites"))!;
    await click(favorites);
    expect(cardTitles()).toEqual(["Gate code"]);
  });

  it("opens a deep-linked note with its related items section", async () => {
    await mount([note("n1", { title: "Branch visit" })], { initialId: "n1" });
    expect(dialog().textContent).toContain("Branch visit");
    expect(dialog().textContent).toContain("No related items");
  });

  it("tells the user when a deep-linked note no longer exists", async () => {
    await mount([note("n1")], { initialId: "missing" });
    expect(toastMock.error).toHaveBeenCalledWith("That note isn't in your vault anymore");
  });
});
