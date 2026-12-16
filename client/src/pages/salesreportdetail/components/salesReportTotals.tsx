// Extracted from ./SalesReportBySaleView.tsx
import { TableCell, TableFooter, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/formatNumber";
import { profitColor } from "../utils";
import type { SalesReportBySaleViewProps } from "./SalesReportBySaleViewTypes";

export function renderTableFooter(
  voucherGroups: SalesReportBySaleViewProps["voucherGroups"],
  plFilter: SalesReportBySaleViewProps["plFilter"],
  col: SalesReportBySaleViewProps["col"],
  formatAmount: SalesReportBySaleViewProps["formatAmount"]
) {
  return (
    <TableFooter className="sticky bottom-0 bg-background border-t">
      <TableRow className="font-semibold">
        <TableCell></TableCell>
        <TableCell />
        <TableCell>
          Total ({voucherGroups.length} sale{voucherGroups.length !== 1 ? "s" : ""}
          {plFilter !== "all" ? `, ${plFilter === "gain" ? "gaining" : "losing"} only` : ""})
        </TableCell>
        {col("qty") && (
          <TableCell className="text-end font-mono">
            {formatNumber(voucherGroups.reduce((s, v) => s + v.totalQty, 0))}
          </TableCell>
        )}
        {renderEmptyRateCells(col)}
        {col("hassanProfitTotal") && (
          <TableCell
            className={`text-end font-mono ${profitColor(voucherGroups.reduce((s, v) => s + v.configuredProfit, 0))}`}
          >
            {formatAmount(Math.abs(voucherGroups.reduce((s, v) => s + v.configuredProfit, 0)))}
          </TableCell>
        )}
        {col("costProfitTotal") && (
          <TableCell
            className={`text-end font-mono ${profitColor(voucherGroups.reduce((s, v) => s + v.costProfit, 0))}`}
          >
            {formatAmount(Math.abs(voucherGroups.reduce((s, v) => s + v.costProfit, 0)))}
          </TableCell>
        )}
      </TableRow>
    </TableFooter>
  );
}
function renderEmptyRateCells(col: SalesReportBySaleViewProps["col"]) {
  return (
    <>
      {col("costPrice") && <TableCell></TableCell>}
      {col("pricePerBale") && <TableCell></TableCell>}
      {col("costProfitBale") && <TableCell></TableCell>}
      {col("hassanPrice") && <TableCell></TableCell>}
      {col("hassanProfitBale") && <TableCell></TableCell>}
    </>
  );
}
