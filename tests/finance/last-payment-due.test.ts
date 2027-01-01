import { describe, expect, it } from "vitest";
import { lastPaymentDueDate } from "@/lib/card-bills";
import type { CreditCard } from "@/lib/types";
import { creditCard } from "../relations/fixtures";

const card = (extra: Partial<CreditCard> = {}) => creditCard("c1", undefined, { statements: undefined, statementDay: undefined, dueDay: undefined, ...extra });

describe("lastPaymentDueDate", () => {
  it("uses the due date of the latest recorded statement", () => {
    const value = card({
      statementDay: 5,
      dueDay: 25,
      statements: [
        { id: "old", statementDate: "2026-10-05", dueDate: "2026-10-25", amount: 900, paidOn: "2026-10-20" },
        { id: "new", statementDate: "2026-11-05", dueDate: "2026-11-27", amount: 1200 },
      ],
    });
    expect(lastPaymentDueDate(value)).toBe("2026-11-27");
  });

  it("prefers the recorded statement even when it is paid", () => {
    const value = card({ statements: [{ id: "b", statementDate: "2026-12-05", dueDate: "2026-12-25", amount: 500, paidOn: "2026-12-08" }] });
    expect(lastPaymentDueDate(value)).toBe("2026-12-25");
  });

  it("returns undefined rather than inventing a date", () => {
    expect(lastPaymentDueDate(card())).toBeUndefined();
    expect(lastPaymentDueDate(card({ statementDay: 5 }))).toBeUndefined();
    expect(lastPaymentDueDate(card({ statementDay: 5, dueDay: 25 }))).toBeUndefined();
  });
});
