// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MoneyKpis } from "@/components/dashboard/money-kpis";
import { BalanceHistory } from "@/components/money/balance-history";
import { MoneyTrend } from "@/components/money/money-trend";
import { BALANCE_HISTORY_LIMIT } from "@/lib/balances";
import { getBalanceTrend, getFinancialSummary, getMoneySummary, getMoneyTrend, trendChange, type TrendPoint } from "@/lib/money";
import type { BalanceChange } from "@/lib/types";
import { vaultState } from "../dashboard/fixtures";
import { account } from "../relations/fixtures";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TODAY = "2026-12-25";
const change = (from: number, to: number, month: number, day: number, year = 2026): BalanceChange => ({ from, to, at: new Date(year, month - 1, day, 12).toISOString() });
const on = (points: TrendPoint[], date: string) => points.find((point) => point.date === date)?.value;

describe("getBalanceTrend", () => {
  it("walks each balance back from today and starts the day before the first record", () => {
    const points = getBalanceTrend([{ amount: 300, history: [change(200, 300, 12, 20), change(100, 200, 12, 10)] }], TODAY);
    expect(points[0]).toEqual({ date: "2026-12-09", value: 100 });
    expect([on(points, "2026-12-10"), on(points, "2026-12-19"), on(points, "2026-12-20")]).toEqual([200, 200, 300]);
    expect(points.at(-1)).toEqual({ date: TODAY, value: 300 });
  });

  it("covers at most 90 days and keeps the older value at the start", () => {
    const points = getBalanceTrend([{ amount: 50, history: [change(10, 50, 1, 5)] }], TODAY);
    expect(points).toHaveLength(91);
    expect(points[0]).toEqual({ date: "2026-09-26", value: 50 });
  });

  it("doesn't treat an account without history as a gain", () => {
    const points = getBalanceTrend([{ amount: 20, history: [change(10, 20, 12, 1)] }, { amount: 1000, history: [] }, { amount: undefined, history: [] }], TODAY);
    expect(points[0].value).toBe(1010);
    expect(points.at(-1)!.value).toBe(1020);
  });

  it("starts where a full history begins, because older changes were dropped", () => {
    const full = Array.from({ length: BALANCE_HISTORY_LIMIT }, (_, index) => change(index + 1, index, 12, 24 - index));
    const points = getBalanceTrend([{ amount: 0, history: full }, { amount: 5, history: [change(1, 5, 10, 1)] }], TODAY);
    expect(points[0].date).toBe("2026-12-05");
  });

  it("ends on the current amount even when a change is dated in the future", () => {
    expect(getBalanceTrend([{ amount: 9, history: [change(4, 9, 12, 27)] }], TODAY).at(-1)!.value).toBe(9);
  });

  it("returns nothing without recorded changes", () => {
    expect(getBalanceTrend([{ amount: 9, history: [] }], TODAY)).toEqual([]);
  });
});

describe("getMoneyTrend", () => {
  it("ends on the total shown elsewhere and leaves out categories that aren't counted", () => {
    const base = {
      bankAccounts: [account("a1", { balance: 0.3, balanceHistory: [change(0.1, 0.3, 12, 1)] })],
    };
    const holdings = [{ id: "w1", kind: "wallet" as const, name: "Wallet", amount: 0.1, balanceHistory: [change(70, 0.1, 12, 2)] }];
    for (const moneyExcluded of [[], ["wallets" as const]]) {
      const state = vaultState(base, { holdings, preferences: { maskByDefault: false, moneyExcluded } } as never);
      const points = getMoneyTrend(getMoneySummary(state), TODAY);
      expect(points.at(-1)!.value).toBe(getFinancialSummary(state).totalMoney);
      expect(points[0].value).toBe(moneyExcluded.length ? 0.1 : 70.1);
    }
  });
});

describe("trendChange", () => {
  const points = getBalanceTrend([{ amount: 80, history: [change(100, 80, 12, 20), change(60, 100, 10, 1)] }], TODAY);

  it("compares with the day asked for, or the first day known", () => {
    expect(trendChange(points, 30)).toEqual({ amount: -20, text: "−₹20.00", period: "in 30 days" });
    expect(trendChange(points, 90)).toEqual({ amount: 20, text: "+₹20.00", period: "since 30-09-2026" });
    expect(trendChange(points, 3)).toEqual({ amount: 0, text: "", period: "No change in 3 days" });
    expect(trendChange([], 30)).toBeUndefined();
  });
});

describe("trend views", () => {
  let container: HTMLDivElement;
  let root: Root;
  const points = getBalanceTrend([{ amount: 300, history: [change(200, 300, 12, 20), change(100, 200, 12, 10)] }], TODAY);

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("reads out a day from the keyboard and returns to the change on blur", () => {
    act(() => root.render(<MoneyTrend points={points} show hasDues />));
    expect(container.textContent).toContain("+₹200.00 since 09-12-2026");
    expect(container.textContent).toContain("Your dues aren’t subtracted here.");
    const slider = container.querySelector<HTMLElement>("[role=slider]")!;
    act(() => slider.focus());
    act(() => void slider.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true })));
    expect(slider.getAttribute("aria-valuetext")).toBe("₹100.00 on 09-12-2026");
    expect(container.textContent).toContain("₹100.00 on 09-12-2026");
    act(() => slider.blur());
    expect(container.textContent).toContain("+₹200.00 since 09-12-2026");
  });

  it("shows no lines or changes while amounts are hidden", () => {
    const summary = { totalMoney: 300, cardLiabilities: 0, personalDebts: 0 };
    const views = (show: boolean) => (
      <>
        <MoneyTrend points={points} show={show} hasDues={false} />
        <MoneyKpis summary={summary} trend={points} hasMoney show={show} />
        <BalanceHistory history={[change(200, 300, 12, 20), change(100, 200, 12, 10)]} show={show} />
      </>
    );
    act(() => root.render(views(true)));
    expect(container.querySelectorAll("svg.text-cat-bank")).toHaveLength(3);
    act(() => root.render(views(false)));
    expect(container.querySelectorAll("svg.text-cat-bank")).toHaveLength(0);
    expect(container.textContent).not.toMatch(/₹\d|₹[^ ]*00/);
  });
});
