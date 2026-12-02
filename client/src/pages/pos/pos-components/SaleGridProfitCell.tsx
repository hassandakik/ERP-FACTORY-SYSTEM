// Extracted from ./SaleGrid.tsx: the P/L per unit and line P/L cells.
import type { SaleRow } from "./posTypes";
import { formatDisplayAmount as formatPosAmount } from "../utils/posCalculations";

interface SaleGridProfitCellProps {
  row: SaleRow;
  /** True for the line P/L column, false for P/L per unit. */
  lineTotal: boolean;
  activeCurrency: string;
  exchangeRate: number | null;
  formatDisplayAmount: (amount: number) => string;
}

function profitColor(value: number): string {
  if (value > 0) return "text-green-700 dark:text-green-400";
  if (value < 0) return "text-red-600 dark:text-red-400";
  return "text-muted-foreground";
}

/** P/L against the configured price, in the grid's display currency; null when no price is configured. */
function profitValue({ row, lineTotal, activeCurrency, exchangeRate }: SaleGridProfitCellProps): number | null {
  const cfgUSD = row.configuredPrice ?? 0;
  if (!row.stockItemId || cfgUSD <= 0) return null;
  const plBaleUSD = row.rateUSD - cfgUSD;
  const plBaleDisplay = activeCurrency === "CFA" && exchangeRate ? plBaleUSD * exchangeRate : plBaleUSD;
  return lineTotal ? plBaleDisplay * row.quantity : plBaleDisplay;
}

export function SaleGridProfitCell(props: SaleGridProfitCellProps) {
  const value = profitValue(props);
  const color = value === null ? "text-muted-foreground" : profitColor(value);
  return (
    <div className={`flex items-center justify-end h-full px-1.5 sm:px-2 font-mono text-xs sm:text-sm ${color}`}>
      {/* P/L is a USD figure; a Kwacha sale shows it as USD, never with a K sign. */}
      {value === null
        ? "—"
        : props.activeCurrency === "ZMW"
          ? formatPosAmount("USD", Number(Math.abs(value).toFixed(2)))
          : props.formatDisplayAmount(Math.abs(value))}
    </div>
  );
}
