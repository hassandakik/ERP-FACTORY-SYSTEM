// Extracted from ./SaleGrid.tsx: the P/L per unit and line P/L cells.
import type { SaleRow } from "./posTypes";
import { formatDisplayAmount as formatPosAmount, posDisplayProfit, posProfitCurrency } from "../utils/posCalculations";

interface SaleGridProfitCellProps {
  row: SaleRow;
  /** True for the line P/L column, false for P/L per unit. */
  lineTotal: boolean;
  activeCurrency: string;
  exchangeRate: number | null;
  formatDisplayAmount: (amount: number) => string;
}

function profitColor(value: number): string {
  if (value > 0) return "text-success-soft-foreground";
  if (value < 0) return "text-destructive-soft-foreground";
  return "text-muted-foreground";
}

/** P/L against the configured price, in the grid's display currency; null when no price is configured. */
function profitValue({ row, lineTotal, activeCurrency, exchangeRate }: SaleGridProfitCellProps): number | null {
  if (!row.stockItemId) return null;
  return posDisplayProfit(row.rateUSD, row.configuredPrice, lineTotal ? row.quantity : 1, activeCurrency, exchangeRate);
}

export function SaleGridProfitCell(props: SaleGridProfitCellProps) {
  const value = profitValue(props);
  const color = value === null ? "text-muted-foreground" : profitColor(value);
  return (
    <div className={`flex items-center justify-end h-full px-1.5 sm:px-2 font-mono text-xs sm:text-sm ${color}`}>
      {value === null
        ? "—"
        : posProfitCurrency(props.activeCurrency, props.exchangeRate) === props.activeCurrency
          ? props.formatDisplayAmount(value)
          : formatPosAmount("USD", value)}
    </div>
  );
}
