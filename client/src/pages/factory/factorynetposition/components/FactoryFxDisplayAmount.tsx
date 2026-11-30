import { factoryFxDisplayTotal } from "../factoryFxDisplayTotal";

export function FactoryFxDisplayAmount({
  rows,
  book,
  formatAmount,
  className = "",
}: {
  rows: readonly { value: number; fxWalletCurrentUsd?: number }[];
  book: number;
  formatAmount: (amount: number) => string;
  className?: string;
}) {
  const current = factoryFxDisplayTotal(rows);
  if (current === undefined) return <span className={className}>{formatAmount(book)}</span>;

  return (
    <span className="flex flex-col items-end shrink-0 text-right whitespace-nowrap">
      <span className={className}>{formatAmount(current)}</span>
      <span className="text-[10px] font-normal text-muted-foreground">At Settings rate</span>
      <span className="text-[10px] font-normal text-muted-foreground">
        Book {formatAmount(book)} · FX separate
      </span>
    </span>
  );
}
