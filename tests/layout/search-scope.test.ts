import { describe, expect, it } from "vitest";
import type { VaultState } from "@/lib/vault-store";
import { searchVault } from "@/components/layout/vault-search";
import { creditCard, credential, doc, note } from "../relations/fixtures";
import { vaultState } from "../dashboard/fixtures";

const at = "2026-11-01T00:00:00Z";
const state = vaultState(
  {
    documents: [doc("d1", { title: "Travel insurance", tags: ["travel"] })],
    creditCards: [creditCard("cc1", undefined, { nickname: "Travel card" })],
    credentials: [credential("c1", { name: "Travel site" })],
    notes: [note("n1", { title: "Goa", tags: ["travel"] }), note("n2", { title: "Travel ideas" })],
  },
  {
    holdings: [{ id: "h1", kind: "wallet", name: "Paytm", amount: 1250 }],
    debts: [{ id: "x1", direction: "i-owe", counterparty: "Ravi", amount: 5000, note: "Scooter repair", createdAt: at, updatedAt: at }],
    reminders: [{ id: "r1", title: "Rent", date: "2026-11-30", note: "Pay by cheque", bill: { amount: 25000 }, files: [], urls: [], notify: false, createdAt: at, updatedAt: at }],
    shares: [{ id: "s1", documentIds: ["d1"], status: "revoked", activity: [], link: { id: "l1", url: "", createdAt: at, expiresAt: at, allowDownload: false, views: 0, recipient: "Meera" } }],
  } as unknown as Partial<VaultState>
);

const find = (query: string, options?: Parameters<typeof searchVault>[2]) => searchVault(state, query, options).flatMap((group) => group.results);
const keys = (query: string) => find(query).map((result) => result.key).sort();

describe("search beyond linkable items", () => {
  it("finds wallets, debts, shared links and reminder notes", () => {
    expect(find("paytm")[0]).toMatchObject({ key: "holdings:h1", href: "/money" });
    expect(find("ravi")[0]).toMatchObject({ key: "debts:x1", href: "/money#money-owed", subtitle: "You owe" });
    expect(find("meera")[0]).toMatchObject({ key: "shares:s1", href: "/shared?id=s1" });
    expect(find("cheque")[0]).toMatchObject({ key: "reminders:r1", match: "Note: Pay by cheque" });
    expect(find("cheque", { masked: true })[0].match).toBe("Matches note");
  });

  it("finds amounts without showing them", () => {
    expect(find("25,000")[0]).toMatchObject({ key: "reminders:r1", match: "Matches amount" });
    expect(find("₹1250")[0].key).toBe("holdings:h1");
    expect(keys("1")).not.toContain("holdings:h1");
  });
});

describe("search prefixes", () => {
  it("limits results to one type", () => {
    expect(keys("card: travel")).toEqual(["creditCards:cc1"]);
    expect(keys("doc:travel")).toEqual(["documents:d1"]);
    expect(keys("PW: travel")).toEqual(["credentials:c1"]);
    expect(keys("card:")).toEqual(["creditCards:cc1"]);
  });

  it("matches only tags after #", () => {
    expect(keys("#travel")).toEqual(["documents:d1", "notes:n1"]);
    expect(keys("#travel goa")).toEqual(["notes:n1"]);
    expect(keys("doc: #travel")).toEqual(["documents:d1"]);
  });
});
