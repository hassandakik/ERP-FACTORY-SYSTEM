// Extracted from ./SalesReportBySaleView.tsx
import { TableCell, TableFooter, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/formatNumber";
import { profitColor } from "../utils";
import type { SalesReportBySaleViewProps } from "./SalesReportBySaleViewTypes";
import { SalesReportMessage } from "@/i18n/catalog/sales-report";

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
          <SalesReportMessage
            k="sales-report.totalSales3"
            params={{
              count: voucherGroups.length,
              value:
                plFilter !== "all" ? (
                  <SalesReportMessage
                    k="sales-report.only"
                    params={{
                      value: String(
                        plFilter === "gain" ? (
                          <SalesReportMessage k="sales-report.gaining2" />
                        ) : (
                          <SalesReportMessage k="sales-report.losing2" />
                        )
                      ),
                    }}
                  />
                ) : (
                  ""
                ),
            }}
          />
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
