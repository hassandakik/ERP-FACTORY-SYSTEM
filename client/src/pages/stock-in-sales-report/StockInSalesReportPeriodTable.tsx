import { StockReportColumnControls, useStockReportColumnMenus, type StockReportColumn } from "../stock-ledger/stockReportColumnMenus";
import type { StockInSalesRow } from "./StockInSalesReportSummaryModel";
// Extracted from ./StockInSalesReport.tsx
import { ChevronRight, TrendingDown } from "lucide-react";
import { ErpListTable } from "@/erp-core";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/formatNumber";
import type { useStockInSalesReportSummaryModel } from "./StockInSalesReportSummaryModel";

export function StockInSalesReportPeriodTable({ m }: { m: ReturnType<typeof useStockInSalesReportSummaryModel> }) {
  const definitions: StockReportColumn<StockInSalesRow>[] = [
    { id: "period", label: m.periodColumnLabel, kind: "text", value: (r) => r.periodKey },
    { id: "opening", label: "Opening", kind: "number", value: (r) => r.openingStockQty },
    { id: "in", label: "Stock In", kind: "number", value: (r) => r.stockInQty },
    { id: "out", label: "Stock Out", kind: "number", value: (r) => r.stockOutQty },
    { id: "closing", label: "Stock in Hand", kind: "number", value: (r) => r.closingStockQty },
    { id: "value", label: "Stock Value", kind: "number", value: (r) => r.closingStockValue },
    { id: "sales", label: "Sales", kind: "number", value: (r) => r.totalSales },
    { id: "profit", label: "Gross Profit", kind: "number", value: (r) => r.costProfit },
  ];
  const complete = m.reportRowsComplete && !m.isLoading && !m.isFetching && !m.isError;
  const menus = useStockReportColumnMenus(complete ? m.rows : [], definitions, JSON.stringify([m.filterScope, complete]), "stock-flow-period");
  const visible = complete ? menus.filteredRows : m.rows;
  return (
    <div>
      <p className="mb-3 text-xs text-muted-foreground">
        {m.grouping === "daily"
          ? "Daily stock movement and profitability · Click a day for that day's full details"
          : m.grouping === "yearly"
            ? "Yearly stock movement and profitability · Click a year for full details"
            : "Monthly stock movement and profitability · Click a month for full details"}
      </p>
      {complete && <StockReportColumnControls menus={menus} />}
      <div className="overflow-hidden rounded-xl border max-sm:overflow-visible max-sm:border-0">
        <div className="overflow-x-auto">
          <ErpListTable
            pageKey="stock-in-sales-report"
            companyId={m.selectedCompany?.id}
            className="min-w-[900px]"
            mobileLayout="cards"
            scrollLabel="Stock and sales reporting"
          >
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead>{complete ? menus.render("period", "desktop") : m.periodColumnLabel}</TableHead>
                <TableHead className="text-end">{complete ? menus.render("opening", "desktop") : "Opening"}</TableHead>
                <TableHead className="text-end">{complete ? menus.render("in", "desktop") : "Stock In"}</TableHead>
                <TableHead className="text-end">{complete ? menus.render("out", "desktop") : "Stock Out"}</TableHead>
                <TableHead className="text-end">{complete ? menus.render("closing", "desktop") : "Stock in Hand"}</TableHead>
                <TableHead className="text-end">{complete ? menus.render("value", "desktop") : "Stock Value"}</TableHead>
                <TableHead className="text-end">{complete ? menus.render("sales", "desktop") : "Sales"}</TableHead>
                <TableHead className="text-end">{complete ? menus.render("profit", "desktop") : "Gross Profit"}</TableHead>
                <TableHead className="w-8" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {m.isLoading ? (
                Array.from({ length: 6 }).map((_, index) => (
                  <TableRow key={index}>
                    {Array.from({ length: 9 }).map((__, cellIndex) => (
                      <TableCell key={cellIndex}>
                        <Skeleton className={`h-4 ${cellIndex === 0 ? "w-28" : "ms-auto w-20"}`} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : m.isError ? (
                <TableRow>
                  <TableCell colSpan={9}>
                    <div className="flex flex-col items-center gap-3 py-10 text-center">
                      <TrendingDown className="h-6 w-6 text-destructive" />
                      <p className="text-sm font-medium">Unable to load the report</p>
                      <p className="text-xs text-muted-foreground">{m.error?.message}</p>
                      <Button variant="outline" size="sm" onClick={() => m.refetch()}>
                        Retry
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ) : m.rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="py-10 text-center text-sm text-muted-foreground">
                    No stock or sales activity found for these filters.
                  </TableCell>
                </TableRow>
              ) : (
                <>
                  {visible.map((row) => {
                    const profitClass =
                      row.costProfit > 0
                        ? "text-success-soft-foreground"
                        : row.costProfit < 0
                          ? "text-destructive-soft-foreground"
                          : "text-muted-foreground";
                    return (
                      <TableRow
                        key={row.periodKey}
                        className="cursor-pointer hover:bg-muted/40"
                        onClick={() => m.openDetail(row)}
                      >
                        <TableCell className="py-3 font-medium">{m.formatPeriodLabel(row)}</TableCell>
                        <TableCell className="text-end font-mono">{formatNumber(row.openingStockQty, 0)}</TableCell>
                        <TableCell className="text-end font-mono">{formatNumber(row.stockInQty, 0)}</TableCell>
                        <TableCell className="text-end font-mono">{formatNumber(row.stockOutQty, 0)}</TableCell>
                        <TableCell className="text-end font-mono font-semibold">
                          {formatNumber(row.closingStockQty, 0)}
                        </TableCell>
                        <TableCell className="text-end font-mono">{m.formatAmount(row.closingStockValue)}</TableCell>
                        <TableCell className="text-end font-mono">{m.formatAmount(row.totalSales)}</TableCell>
                        <TableCell className={`text-end font-mono font-semibold ${profitClass}`}>
                          {m.formatSignedAmount(row.costProfit)}
                        </TableCell>
                        <TableCell>
                          <ChevronRight className="h-4 w-4 text-muted-foreground rtl:-scale-x-100" />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {visible.length === 0 && <TableRow><TableCell colSpan={9} className="py-6 text-center text-muted-foreground">No periods match the column filters.</TableCell></TableRow>}
                  <TableRow className="bg-muted/40 font-semibold hover:bg-muted/40">
                    <TableCell className="text-xs uppercase tracking-wide text-muted-foreground">Total</TableCell>
                    <TableCell className="text-end font-mono">{formatNumber(m.summary.openingStockQty, 0)}</TableCell>
                    <TableCell className="text-end font-mono">{formatNumber(m.summary.stockInQty, 0)}</TableCell>
                    <TableCell className="text-end font-mono">{formatNumber(m.summary.stockOutQty, 0)}</TableCell>
                    <TableCell className="text-end font-mono">{formatNumber(m.summary.closingStockQty, 0)}</TableCell>
                    <TableCell className="text-end font-mono">{m.formatAmount(m.summary.closingStockValue)}</TableCell>
                    <TableCell className="text-end font-mono">{m.formatAmount(m.summary.totalSales)}</TableCell>
                    <TableCell className="text-end font-mono">{m.formatSignedAmount(m.summary.costProfit)}</TableCell>
                    <TableCell />
                  </TableRow>
                </>
              )}
            </TableBody>
          </ErpListTable>
        </div>
      </div>
    </div>
  );
}
