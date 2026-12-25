import { describe, expect, it } from "vitest";
import { getNavItem, isActivePath, moduleNavItems, navGroups } from "@/lib/nav";
import { orderedModules } from "@/lib/pinned-modules";

const hrefs = (items: { href: string }[]) => items.map((item) => item.href);

describe("navigation", () => {
  it("puts Bills & Dates directly under Home", () => {
    expect(hrefs(navGroups[0].items)).toEqual(["/", "/notes/dates"]);
  });

  it("lists Shared links under Documents", () => {
    const docs = hrefs(navGroups.find((group) => group.items.some((item) => item.href === "/documents"))!.items);
    expect(docs.indexOf("/shared")).toBe(docs.indexOf("/documents") + 1);
    expect(getNavItem("/shared")?.label).toBe("Shared links");
  });

  it("keeps every module except Home pinnable", () => {
    expect(hrefs(moduleNavItems)).not.toContain("/");
    expect(hrefs(moduleNavItems)).toEqual(expect.arrayContaining(["/notes/dates", "/shared"]));
    expect(hrefs(orderedModules)).toEqual(expect.arrayContaining(["/notes/dates", "/shared"]));
  });

  it("gives each money screen its own tint", () => {
    const tints = ["/money", "/bank-accounts", "/debit-cards", "/credit-cards"].map((href) => getNavItem(href)?.tint);
    expect(new Set(tints).size).toBe(4);
  });

  it("marks only the most specific item active", () => {
    expect(isActivePath("/notes/dates", "/notes/dates")).toBe(true);
    expect(isActivePath("/notes/dates", "/notes")).toBe(false);
    expect(isActivePath("/notes", "/notes")).toBe(true);
    expect(isActivePath("/money/update", "/money")).toBe(true);
    expect(isActivePath("/documents", "/")).toBe(false);
    expect(getNavItem("/notes/dates")?.label).toBe("Bills & dates");
  });
});
