// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import type { CreditCard } from "@/lib/types";
import { CardPortfolio } from "@/components/credit-cards/card-portfolio";
import { creditCard } from "../relations/fixtures";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function textOf(card: CreditCard, today: string) {
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<CardPortfolio cards={[card]} today={today} show />));
  const text = container.textContent ?? "";
  await act(async () => root.unmount());
  return text;
}

const statements = [{ id: "b1", statementDate: "2026-12-05", dueDate: "2026-12-25", amount: 300 }];

describe("CardPortfolio", () => {
  it("reports an overdue bill instead of saying nothing is due", async () => {
    const text = await textOf(creditCard("cc1", undefined, { outstanding: 300, statements }), "2026-12-26");
    expect(text).toContain("1 bill overdue");
    expect(text).not.toContain("Nothing due");
  });

  it("asks to check a bill whose autopay date has passed", async () => {
    const text = await textOf(creditCard("cc1", "acc1", { outstanding: 300, statements }), "2026-12-26");
    expect(text).toContain("1 bill to check");
    expect(text).not.toContain("Nothing due");
  });

  it("shows the next due date and says when nothing is due", async () => {
    expect(await textOf(creditCard("cc1", undefined, { outstanding: 300, statements }), "2026-12-20")).toContain("Next due 25 Dec");
    expect(await textOf(creditCard("cc1", undefined, { statementDay: undefined, dueDay: undefined }), "2026-12-20")).toContain("Nothing due");
  });

  it("asks for a bill that was not added instead of calling it due", async () => {
    const text = await textOf(creditCard("cc1", undefined, { outstanding: 300, statements: undefined }), "2026-12-26");
    expect(text).toContain("1 bill to add");
    expect(text).not.toContain("overdue");
  });
});
