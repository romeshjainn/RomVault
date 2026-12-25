import { monthlyBankFlow } from "@/lib/money";
import type { Transaction } from "@/lib/types";
import { Amount } from "@/components/money/amount";

type MoneyFlowProps = { transactions: readonly Transaction[]; today: string };

const monthName = (month: string, style: "short" | "long") => new Intl.DateTimeFormat("en-IN", { month: style }).format(new Date(`${month}-01T00:00:00`));

export function MoneyFlow({ transactions, today }: MoneyFlowProps) {
  const flow = monthlyBankFlow(transactions, today);
  const active = flow.filter((item) => item.moneyIn > 0 || item.moneyOut > 0).length;
  if (active === 0) return null;
  const peak = Math.max(...flow.flatMap((item) => [item.moneyIn, item.moneyOut]));
  const height = (value: number) => (value / peak) * 40;
  const current = flow[flow.length - 1];

  return (
    <div className="mt-3 rounded-lg border p-3">
      <h3 className="text-xs font-medium text-muted-foreground">This month, bank accounts</h3>
      <dl className="mt-1 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <div className="flex items-center gap-1.5">
          <span className="size-2 rounded-sm bg-cat-bank" aria-hidden />
          <dt className="text-muted-foreground">In</dt>
          <dd className="font-medium">
            <Amount value={current.moneyIn} show />
          </dd>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="size-2 rounded-sm bg-muted-foreground" aria-hidden />
          <dt className="text-muted-foreground">Out</dt>
          <dd className="font-medium">
            <Amount value={current.moneyOut} show />
          </dd>
        </div>
        <div className="flex items-center gap-1.5">
          <dt className="text-muted-foreground">Net</dt>
          <dd className="font-medium">
            {current.net !== 0 && <span className="font-mono">{current.net > 0 ? "+" : "−"}</span>}
            <Amount value={Math.abs(current.net)} show />
          </dd>
        </div>
      </dl>
      {active > 1 && <div className="mt-2 grid grid-cols-6 gap-2" aria-hidden>
        {flow.map((item) => (
          <div key={item.month} className="text-center">
            <svg viewBox="0 0 20 40" preserveAspectRatio="none" className="h-10 w-full">
              <rect x="1" y={40 - height(item.moneyIn)} width="8" height={height(item.moneyIn)} className="fill-cat-bank" />
              <rect x="11" y={40 - height(item.moneyOut)} width="8" height={height(item.moneyOut)} className="fill-muted-foreground" />
            </svg>
            <span className="text-xs text-muted-foreground">{monthName(item.month, "short")}</span>
          </div>
        ))}
      </div>}
      <ul className="sr-only">
        {flow.map((item) => (
          <li key={item.month}>
            {monthName(item.month, "long")}: in <Amount value={item.moneyIn} show />, out <Amount value={item.moneyOut} show />
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">From recorded payments. Transfers made here and balance edits aren&apos;t counted.</p>
    </div>
  );
}
