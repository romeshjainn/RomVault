import { describe, expect, it } from "vitest";
import type { Holding, MoneyCountable } from "@/lib/types";
import { getFinancialSummary, getMoneySummary, sumMoney } from "@/lib/money";
import { owedOf } from "@/lib/credit-cards";
import { account, creditCard } from "../relations/fixtures";
import { vaultState } from "../dashboard/fixtures";

const holding = (id: string, kind: Holding["kind"], amount: number): Holding => ({ id, kind, name: id, amount });

const state = vaultState(
  {
    bankAccounts: [account("a1", { balance: 1000.1 }), account("a2", { balance: 200.2 }), account("a3", { balance: undefined })],
    creditCards: [creditCard("c1", undefined, { outstanding: 1051.55 })],
  },
  {
    holdings: [holding("paytm", "wallet", 50.5), holding("cash", "cash", 300), holding("fund", "mutual-fund", 5000), holding("share", "stock", 2500.75)],
    preferences: { maskByDefault: false, moneyOwed: [{ id: "o1", name: "Ravi", amount: 400.25 }] },
  }
);

describe("getFinancialSummary", () => {
  it("matches getMoneySummary totals", () => {
    const money = getMoneySummary(state);
    const summary = getFinancialSummary(state);
    expect(summary.totalMoney).toBe(money.total);
    expect(summary.cardLiabilities).toBe(money.outstanding);
    expect(summary.personalDebts).toBe(money.owed);
    expect(summary.byCategory).toEqual(Object.fromEntries(money.categories.map((category) => [category.id, category.total])));
    expect(summary).toEqual({
      totalMoney: 9051.55,
      cardLiabilities: 1051.55,
      personalDebts: 400.25,
      receivables: 0,
      pf: 0,
      byCategory: { bank: 1200.3, wallets: 50.5, cash: 300, investments: 7500.75, cards: 1051.55 },
      byCategoryCounted: { bank: 1200.3, wallets: 50.5, cash: 300, investments: 7500.75, cards: 1051.55 },
      excluded: [],
    });
  });

  it("gives the totals the bank and card screens show, with an overpaid card owing nothing", () => {
    const bankAccounts = [account("a1", { balance: 0.1 }), account("a2", { balance: 0.2 }), account("a3", { balance: undefined })];
    const creditCards = [creditCard("c1", undefined, { outstanding: 1051.55 }), creditCard("c2", undefined, { outstanding: -200 })];
    const summary = getFinancialSummary(vaultState({ bankAccounts, creditCards }));
    expect(summary.byCategory.bank).toBe(sumMoney(bankAccounts.map(({ balance }) => balance)));
    expect(summary.cardLiabilities).toBe(sumMoney(creditCards.map(owedOf)));
    expect(summary).toMatchObject({ byCategory: { bank: 0.3 }, cardLiabilities: 1051.55 });
  });

  it("adds amounts in paise without floating point drift", () => {
    const paise = vaultState(
      { bankAccounts: [account("a1", { balance: 0.1 }), account("a2", { balance: 0.2 })], creditCards: [creditCard("c1", undefined, { outstanding: 0.1 }), creditCard("c2", undefined, { outstanding: 0.2 })] },
      { preferences: { maskByDefault: false, moneyOwed: [{ id: "o1", name: "A", amount: 0.1 }, { id: "o2", name: "B", amount: 0.2 }] } }
    );
    expect(getFinancialSummary(paise)).toMatchObject({ totalMoney: 0.3, cardLiabilities: 0.3, personalDebts: 0.3 });
  });

  it("leaves excluded categories out of total money but keeps their category totals", () => {
    const moneyExcluded: MoneyCountable[] = ["investments", "cash"];
    const excluded = { ...state, preferences: { maskByDefault: false, moneyExcluded } };
    const summary = getFinancialSummary(excluded);
    expect(summary.totalMoney).toBe(1250.8);
    expect(summary.byCategory.investments).toBe(7500.75);
    expect(summary.byCategory.cash).toBe(300);
    expect(summary.excluded).toEqual(moneyExcluded);
    expect(summary.byCategoryCounted).toEqual({ bank: 1200.3, wallets: 50.5, cash: 0, investments: 0, cards: 1051.55 });
    expect(sumMoney([summary.byCategoryCounted.bank, summary.byCategoryCounted.wallets, summary.byCategoryCounted.cash, summary.byCategoryCounted.investments])).toBe(summary.totalMoney);
  });

  it("never lets a card surplus raise card liabilities or total money", () => {
    const base = vaultState({ bankAccounts: [account("a1", { balance: 1000 })], creditCards: [creditCard("c1", undefined, { outstanding: 600 })] });
    const withSurplus = vaultState({
      bankAccounts: [account("a1", { balance: 1000 })],
      creditCards: [creditCard("c1", undefined, { outstanding: 600 }), creditCard("c2", undefined, { outstanding: -250.5 })],
    });
    expect(getFinancialSummary(withSurplus)).toMatchObject({ totalMoney: 1000, cardLiabilities: 600 });
    expect(getFinancialSummary(withSurplus).cardLiabilities).toBe(getFinancialSummary(base).cardLiabilities);
  });

  it("keeps liabilities out of total money", () => {
    const summary = getFinancialSummary(state);
    expect(summary.totalMoney).toBe(getFinancialSummary({ ...state, creditCards: [], preferences: { maskByDefault: false } }).totalMoney);
  });

  it("is all zeros for an empty vault", () => {
    expect(getFinancialSummary(vaultState())).toEqual({
      totalMoney: 0,
      cardLiabilities: 0,
      personalDebts: 0,
      receivables: 0,
      pf: 0,
      byCategory: { bank: 0, wallets: 0, cash: 0, investments: 0, cards: 0 },
      byCategoryCounted: { bank: 0, wallets: 0, cash: 0, investments: 0, cards: 0 },
      excluded: [],
    });
  });
});
