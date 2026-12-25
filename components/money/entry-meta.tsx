import { investmentGain, type MoneyEntry } from "@/lib/money";
import { cn } from "@/lib/utils";
import { Amount } from "@/components/money/amount";

type EntryMetaProps = { entry: MoneyEntry; show: boolean };

export function EntryMeta({ entry, show }: EntryMetaProps) {
  const result = entry.source.type === "holding" ? investmentGain(entry.source.holding) : undefined;
  return (
    <span className="block text-xs sm:truncate text-muted-foreground">
      {entry.note ? (
        <>
          <Amount value={entry.note.amount} show={show} /> {entry.note.label}
          {result && show && (
            <span className={cn(result.gain > 0 && "text-success")}>
              {" · "}
              {result.gain < 0 ? "−" : "+"}
              <Amount value={Math.abs(result.gain)} show={show} /> ({result.gain < 0 ? "−" : "+"}
              {Math.abs(result.percent)}%)
            </span>
          )}
        </>
      ) : (
        entry.subtitle
      )}
    </span>
  );
}
