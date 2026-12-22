// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { confirmExit, EXIT_INTERVAL_MS, findBackTarget, handleBack } from "@/lib/native/back-navigation";

const entry = (path: string) => ({ url: `https://vault.example${path}`, key: path });
let now = 100_000;

function actions() {
  return { navigateHome: vi.fn(), requestExit: vi.fn() };
}

beforeEach(() => {
  now += 100_000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  Object.defineProperty(Element.prototype, "checkVisibility", { configurable: true, value: () => true });
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(Element.prototype, "checkVisibility");
  document.body.replaceChildren();
});

describe("findBackTarget", () => {
  it("skips entries for the current page and stops at sign-in or an unknown entry", () => {
    expect(findBackTarget([entry("/notes"), entry("/cards"), entry("/cards?id=1")], 2, "/cards")).toBe("/notes");
    expect(findBackTarget([entry("/notes"), entry("/login"), entry("/cards")], 2, "/cards")).toBeNull();
    expect(findBackTarget([entry("/notes"), entry("/index.html"), entry("/cards")], 2, "/cards")).toBeNull();
    expect(findBackTarget([entry("/notes"), { url: null, key: "x" }, entry("/cards")], 2, "/cards")).toBeNull();
    expect(findBackTarget([entry("/cards")], 0, "/cards")).toBeNull();
  });
});

describe("confirmExit", () => {
  it("needs a second press inside the interval", () => {
    expect(confirmExit()).toBe(false);
    now += EXIT_INTERVAL_MS + 1;
    expect(confirmExit()).toBe(false);
    now += EXIT_INTERVAL_MS - 1;
    expect(confirmExit()).toBe(true);
    expect(confirmExit()).toBe(false);
  });
});

describe("handleBack", () => {
  it("closes an open dialog with Escape and does nothing else", () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.dataset.state = "open";
    document.body.append(dialog);
    const onKey = vi.fn((event: KeyboardEvent) => {
      if (event.key === "Escape") dialog.remove();
    });
    document.addEventListener("keydown", onKey);
    const run = actions();
    handleBack(run);
    document.removeEventListener("keydown", onKey);
    expect(onKey).toHaveBeenCalledOnce();
    expect(run.requestExit).not.toHaveBeenCalled();
    now += 100;
    handleBack(run);
    expect(run.requestExit).not.toHaveBeenCalled();
    now += 1_000;
    handleBack(run);
    expect(run.requestExit).toHaveBeenCalledOnce();
  });

  it("goes home from a page with no history", () => {
    window.history.replaceState(null, "", "/notes");
    const run = actions();
    handleBack(run);
    expect(run.navigateHome).toHaveBeenCalledOnce();
    expect(run.requestExit).not.toHaveBeenCalled();
  });
});
