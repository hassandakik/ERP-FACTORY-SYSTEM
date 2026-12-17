import type { AccountStatementRow } from "./AccountTransactionRowsModel";
import { TableCell } from "@/components/ui/table";

export function formatOpeningBalance(isSupplier: boolean, openingBalance: number, fmt: (amt: number) => string) {
  return isSupplier
    ? openingBalance > 0
      ? fmt(openingBalance)
      : "—"
    : openingBalance < 0
      ? fmt(Math.abs(openingBalance))
      : "—";
}

export function renderOpeningBalance(
  hideBalances: false,
  isSupplier: boolean,
  openingBalance: number,
  fmt: (amt: number) => string
) {
  return (
    !hideBalances &&
    (isSupplier
      ? openingBalance < 0
        ? fmt(Math.abs(openingBalance))
        : "—"
      : openingBalance > 0
        ? fmt(openingBalance)
        : "—")
  );
}

export function renderDebitTotals(
  hideBalances: boolean,
  v: AccountStatementRow,
  formatTransactionAmount: ((amt: number | string, currency: string) => string) | undefined,
  fmt: (amt: number) => string
) {
  return (
    !hideBalances && (
      <TableCell className="py-3 text-end font-mono text-sm tabular-nums">
        {v.totalDebit > 0 ? (
          <span className="text-foreground">
            {formatTransactionAmount && v.transactionCurrency
              ? formatTransactionAmount(v.transactionDebitAmount || v.totalDebit, v.transactionCurrency)
              : fmt(v.totalDebit)}
          </span>
        ) : (
          <span className="text-muted-foreground/40">—</span>
        )}
      </TableCell>
    )
  );
}
