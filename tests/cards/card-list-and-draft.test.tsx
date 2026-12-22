// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { clearCardDraft, peekCardDraft, stashCardDraft } from "@/components/debit-cards/card-draft-stash";
import { CardList } from "@/components/finance/card-list";
import { FlipCard } from "@/components/finance/flip-card";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const items = [{ id: "a" }, { id: "b" }];

function mount(node: React.ReactNode) {
  window.matchMedia ??= (() => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollTo ??= () => undefined;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(node));
  return host;
}

describe("card draft stash", () => {
  it("keeps the draft in memory only and drops it when the vault locks", () => {
    const listeners: (() => void)[] = [];
    const stored = localStorage.length + sessionStorage.length;
    stashCardDraft({ number: "4111111111111111" }, (listener) => {
      listeners.push(listener);
      return () => undefined;
    });
    expect(peekCardDraft()).toEqual({ number: "4111111111111111" });
    expect(localStorage.length + sessionStorage.length).toBe(stored);
    listeners.forEach((listener) => listener());
    expect(peekCardDraft()).toBeUndefined();
    clearCardDraft();
  });
});

describe("CardList", () => {
  it("drives the detail panel with tabs", () => {
    const onSelect = vi.fn();
    const host = mount(
      <CardList items={items} selectedId="a" onSelect={onSelect} getId={(item) => item.id} getRow={(item) => ({ leading: null, title: item.id })} label="Cards" />
    );
    const tabs = host.querySelectorAll<HTMLElement>("[role=tab]");
    expect(tabs[0].id).toBe("strip-tab-a");
    expect(tabs[0].getAttribute("aria-controls")).toBe("strip-panel");
    act(() => tabs[1].click());
    expect(onSelect).toHaveBeenCalledWith("b");
  });
});

describe("flip state for assistive tech", () => {
  it("sets aria-expanded and hides the front while the back shows", () => {
    const host = mount(
      <FlipCard
        items={items}
        selectedId="a"
        onSelect={() => undefined}
        getId={(item) => item.id}
        getLabel={(item) => item.id}
        label="Cards"
        noun="Card"
        reveal={{ revealed: { id: "a" }, toggle: () => undefined, hide: () => undefined, flipBack: () => undefined }}
        renderFront={(item) => <span>front {item.id}</span>}
        renderBack={() => <span>back</span>}
      />
    );
    const [open, other] = host.querySelectorAll<HTMLElement>("[role=tab]");
    expect(open.getAttribute("aria-expanded")).toBe("true");
    expect(open.querySelector("[aria-hidden=true]")?.textContent).toContain("front a");
    expect(other.hasAttribute("aria-expanded")).toBe(false);
  });
});
