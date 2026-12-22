import { describe, expect, it } from "vitest";
import { FileText } from "lucide-react";
import type { CardBill } from "@/lib/card-bills";
import type { ExpiringItem } from "@/lib/selectors";
import type { Debt, Reminder } from "@/lib/types";
import { getAttentionItems } from "@/components/dashboard/attention-items";
import { cardsNote, debtsNote, totalNote, updatedLabel } from "@/components/dashboard/kpi-notes";
import { creditCard } from "../relations/fixtures";

const now = new Date(2026, 10, 29, 12, 0, 0);

const bill = (key: string, daysLeft: number | undefined, extra: Partial<CardBill> = {}): CardBill => ({
  key,
  card: creditCard(key, undefined, { nickname: `Card ${key}` }),
  tone: "soon",
  label: "",
  daysLeft,
  dueDate: daysLeft === undefined ? undefined : `2026-12-${String(Math.max(1, daysLeft)).padStart(2, "0")}`,
  ...extra,
});

const reminder = (id: string, date: string, extra: Partial<Reminder> = {}): Reminder =>
  ({ id, title: `Reminder ${id}`, date, files: [], urls: [], notify: true, createdAt: "", updatedAt: "", ...extra }) as Reminder;

const expiring = (id: string, days: number): ExpiringItem => ({
  id,
  title: `Doc ${id}`,
  subtitle: "",
  date: "2026-12-01",
  status: { tone: days < 0 ? "expired" : "soon", days, label: days < 0 ? "Expired" : `Expires in ${days} days` },
  href: `/documents?id=${id}`,
  icon: FileText,
});

const base = { bills: [], reminders: [], expiring: [], atRiskPasswords: 0, totalItems: 5, now };

describe("getAttentionItems", () => {
  it("is empty when nothing is due", () => {
    expect(getAttentionItems({ ...base, hasRecoveryKey: true, lastBackupAt: "2026-11-20T10:00:00Z" })).toEqual([]);
  });

  it("merges bills, reminders and expiries, keeps bills within 7 days, skips salary and sorts by urgency", () => {
    const items = getAttentionItems({
      ...base,
      bills: [bill("a", 20), bill("b", 5), bill("c", -2)],
      reminders: [reminder("r1", "2026-11-30", { bill: { amount: 500 } }), reminder("s1", "2026-11-29", { salary: {} as Reminder["salary"] })],
      expiring: [expiring("d1", 30), expiring("d2", -3)],
    });
    expect(items.map((item) => item.key)).toEqual(["expiry-d2", "bill-c", "reminder-r1", "bill-b", "expiry-d1"]);
    expect(items.map((item) => item.tone)).toEqual(["destructive", "destructive", "warning", "warning", "neutral"]);
    expect(items[1].href).toBe("/credit-cards?id=c");
    expect(items[2]).toMatchObject({ href: "/notes/dates?id=r1", detail: "Tomorrow", amount: 500 });
  });

  it("adds recovery key, weak passwords and stale backup rows after dated items", () => {
    const items = getAttentionItems({
      ...base,
      expiring: [expiring("d1", 40)],
      hasRecoveryKey: false,
      atRiskPasswords: 3,
      lastBackupAt: "2026-10-13T09:00:00Z",
    });
    expect(items.map((item) => item.key)).toEqual(["expiry-d1", "recovery-key", "passwords", "backup"]);
    expect(items.find((item) => item.key === "backup")).toMatchObject({ title: "Last backup 47 days ago", href: "/settings/data" });
    expect(items.find((item) => item.key === "passwords")).toMatchObject({ title: "3 weak or reused passwords", href: "/passwords?filter=attention" });
    expect(items.find((item) => item.key === "recovery-key")?.href).toBe("/settings/security");
  });

  it("nudges for a first backup only once the vault holds 20 items", () => {
    expect(getAttentionItems({ ...base, totalItems: 19 })).toEqual([]);
    expect(getAttentionItems({ ...base, totalItems: 20 }).map((item) => item.title)).toEqual(["No backup yet"]);
  });
});

describe("KPI notes", () => {
  it("describes the next card bill and colours only urgent ones", () => {
    expect(cardsNote([])).toEqual({ text: "No bill due", tone: "neutral" });
    expect(cardsNote([bill("a", 20), bill("b", 12)])).toEqual({ text: "Next due 12-12-2026", tone: "neutral" });
    expect(cardsNote([bill("a", 20), bill("b", 5)]).tone).toBe("warning");
    expect(cardsNote([bill("c", -2, { dueDate: "2026-11-27" })])).toEqual({ text: "Next due 27-11-2026", tone: "destructive" });
  });

  it("counts people owed and the next due date", () => {
    const debt = (id: string, counterparty: string, extra: Partial<Debt> = {}): Debt => ({
      id,
      direction: "i-owe",
      counterparty,
      amount: 100,
      createdAt: "",
      updatedAt: "",
      ...extra,
    });
    expect(debtsNote([], "2026-11-29")).toBeUndefined();
    expect(debtsNote([debt("1", "Ravi"), debt("2", "ravi"), debt("3", "Meera", { dueDate: "2027-01-12" })], "2026-11-29")).toEqual({
      text: "2 people, next due 12-01-2027",
      tone: "neutral",
    });
    expect(debtsNote([debt("1", "Ravi", { dueDate: "2026-11-20" }), debt("2", "Old", { settledAt: "x" })], "2026-11-29")).toEqual({
      text: "1 person, next due 20-11-2026",
      tone: "destructive",
    });
  });

  it("says when balances were updated and which categories are left out", () => {
    expect(updatedLabel(undefined, "2026-11-29")).toBeUndefined();
    expect(updatedLabel("2026-11-29", "2026-11-29")).toBe("Updated today");
    expect(updatedLabel("2026-11-27", "2026-11-29")).toBe("Updated 2 days ago");
    const categories = [{ id: "investments", label: "PF & Investments" }] as Parameters<typeof totalNote>[0]["categories"];
    expect(totalNote({ updatedOn: "2026-11-28", excluded: ["investments"], categories }, "2026-11-29")).toBe(
      "Updated yesterday. PF & Investments not counted"
    );
    expect(totalNote({ updatedOn: undefined, excluded: [], categories }, "2026-11-29")).toBeUndefined();
  });
});
