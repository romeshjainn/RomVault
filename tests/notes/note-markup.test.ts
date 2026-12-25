import { describe, expect, it } from "vitest";
import { noteFiltersHash, readNoteFilters } from "@/components/notes/note-filters-url";
import { parseNoteBlocks, plainNoteText, splitBold } from "@/components/notes/note-markup";

describe("note markup", () => {
  it("splits text, bullets and numbers and keeps the typed numbers", () => {
    expect(parseNoteBlocks("Plan\nfor May\n\n- Tickets\n* Hotel\n3. Pack\n4) Leave\n\nDone")).toEqual([
      { kind: "text", text: "Plan\nfor May" },
      { kind: "bullets", items: [{ text: "Tickets" }, { text: "Hotel" }] },
      { kind: "numbers", items: [{ value: 3, text: "Pack" }, { value: 4, text: "Leave" }] },
      { kind: "text", text: "Done" },
    ]);
  });

  it("leaves ordinary text alone", () => {
    expect(parseNoteBlocks("-5 degrees\n1.5 litres\n2026. Good year")).toEqual([{ kind: "text", text: "-5 degrees\n1.5 litres\n2026. Good year" }]);
    expect(splitBold("2 ** 3 ** 4")).toEqual([{ bold: false, text: "2 ** 3 ** 4" }]);
  });

  it("finds bold text and strips the markers for previews", () => {
    expect(splitBold("Call **the bank** today")).toEqual([
      { bold: false, text: "Call " },
      { bold: true, text: "the bank" },
      { bold: false, text: " today" },
    ]);
    expect(plainNoteText("Call **the bank** today")).toBe("Call the bank today");
  });
});

describe("note filters in the address", () => {
  it("round-trips and ignores unknown values", () => {
    const filters = { view: "archived", type: "link", tag: "home loan", category: "R&D" } as const;
    expect(readNoteFilters(noteFiltersHash(filters))).toEqual(filters);
    expect(noteFiltersHash({ view: "all", type: "all", tag: null, category: null })).toBe("");
    expect(readNoteFilters("#main-content")).toBeNull();
    expect(readNoteFilters("#view=nope")).toEqual({ view: "all", type: "all", tag: null, category: null });
  });
});
