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
    <span
      className={className}
      title={`At Settings rate; historical book value: ${formatAmount(book)}. FX gain/loss is included separately in report totals.`}
    >
      {formatAmount(current)}
    </span>
  );
}
