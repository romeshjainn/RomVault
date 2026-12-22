import { describe, expect, it } from "vitest";
import { hidesSectionAdd, pageTitle, sectionAddItem } from "@/lib/nav";

describe("sectionAddItem", () => {
  it("opens the form of the current section", () => {
    expect(sectionAddItem("/documents")?.href).toBe("/documents?new=1");
    expect(sectionAddItem("/notes/dates")?.href).toBe("/notes/dates?new=1");
    expect(sectionAddItem("/debit-cards")?.href).toBe("/debit-cards?new=1");
  });

  it("has no single form on Home, Shared or Settings", () => {
    for (const path of ["/", "/shared", "/settings/security"]) expect(sectionAddItem(path)).toBeUndefined();
  });

  it("gives Quick update its own title and no Money add button", () => {
    expect(sectionAddItem("/money/update")).toBeUndefined();
    expect(hidesSectionAdd("/money/update")).toBe(true);
    expect(hidesSectionAdd("/money")).toBe(false);
    expect(pageTitle("/money/update")).toBe("Quick update");
    expect(pageTitle("/money")).toBe("Money");
    expect(pageTitle("/settings/about")).toBe("Settings");
  });
});
