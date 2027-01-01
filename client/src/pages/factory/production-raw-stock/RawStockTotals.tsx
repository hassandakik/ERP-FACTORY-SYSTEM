import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { formatNumber } from "@/lib/format";
import { sumRows } from "@/lib/sumRows";
import { TableTotalRow } from "@/components/ui/table-totals";
import type { RawStockRow } from "./RawStockTableHeader";

/** Totals of the raw stock rows on screen, so they follow the filters. */
export function RawStockTotals({ rows }: { rows: RawStockRow[] }) {
  const displayAmount = useDisplayUsdFormatter();
  if (rows.length === 0) return null;
  const kg = (value: (row: RawStockRow) => string | undefined) => formatNumber(sumRows(rows, value));
  return (
    <TableTotalRow
      labelSpan={1}
      totals={[
        kg((row) => row.receivedKg),
        kg((row) => row.usedKg),
        kg((row) => row.freeKg),
        displayAmount(
          sumRows(rows, (row) => row.valueRemainingUsd),
          0,
          2
        ),
      ]}
      trailing={1}
    />
  );
}
