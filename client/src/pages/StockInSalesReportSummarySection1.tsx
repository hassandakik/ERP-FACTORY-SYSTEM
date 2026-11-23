// Extracted from ./StockInSalesReport.tsx
import { ChevronRight, TrendingDown } from "lucide-react";
import { ErpListTable } from "@/erp-core";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/formatNumber";
import type { useStockInSalesReportSummaryModel } from "./StockInSalesReportSummaryModel";

export function StockInSalesReportSummarySection1({ m }: { m: ReturnType<typeof useStockInSalesReportSummaryModel> }) {
  return (
    <div>
      <p className="mb-3 text-xs text-muted-foreground">
        {m.grouping === "daily"
          ? "Daily stock movement and profitability · Click a day for that day's full details"
          : m.grouping === "yearly"
            ? "Yearly stock movement and profitability · Click a year for full details"
            : "Monthly stock movement and profitability · Click a month for full details"}
      </p>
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
                <TableHead>{m.periodColumnLabel}</TableHead>
                <TableHead className="text-right">Opening</TableHead>
                <TableHead className="text-right">Stock In</TableHead>
                <TableHead className="text-right">Stock Out</TableHead>
                <TableHead className="text-right">Stock in Hand</TableHead>
                <TableHead className="text-right">Stock Value</TableHead>
                <TableHead className="text-right">Sales</TableHead>
                <TableHead className="text-right">Gross Profit</TableHead>
                <TableHead className="w-8" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {m.isLoading ? (
                Array.from({ length: 6 }).map((_, index) => (
                  <TableRow key={index}>
                    {Array.from({ length: 9 }).map((__, cellIndex) => (
                      <TableCell key={cellIndex}>
                        <Skeleton className={`h-4 ${cellIndex === 0 ? "w-28" : "ml-auto w-20"}`} />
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
                  {m.rows.map((row) => {
                    const profitClass =
                      row.costProfit > 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : row.costProfit < 0
                          ? "text-red-600 dark:text-red-400"
                          : "text-muted-foreground";
                    return (
                      <TableRow
                        key={row.periodKey}
                        className="cursor-pointer hover:bg-muted/40"
                        onClick={() => m.openDetail(row)}
                      >
                        <TableCell className="py-3 font-medium">{m.formatPeriodLabel(row)}</TableCell>
                        <TableCell className="text-right font-mono">{formatNumber(row.openingStockQty, 0)}</TableCell>
                        <TableCell className="text-right font-mono">{formatNumber(row.stockInQty, 0)}</TableCell>
                        <TableCell className="text-right font-mono">{formatNumber(row.stockOutQty, 0)}</TableCell>
                        <TableCell className="text-right font-mono font-semibold">
                          {formatNumber(row.closingStockQty, 0)}
                        </TableCell>
                        <TableCell className="text-right font-mono">{m.formatAmount(row.closingStockValue)}</TableCell>
                        <TableCell className="text-right font-mono">{m.formatAmount(row.totalSales)}</TableCell>
                        <TableCell className={`text-right font-mono font-semibold ${profitClass}`}>
                          {m.formatSignedAmount(row.costProfit)}
                        </TableCell>
                        <TableCell>
                          <ChevronRight className="h-4 w-4 text-muted-foreground" />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  <TableRow className="bg-muted/40 font-semibold hover:bg-muted/40">
                    <TableCell className="text-xs uppercase tracking-wide text-muted-foreground">Total</TableCell>
                    <TableCell className="text-right font-mono">{formatNumber(m.summary.openingStockQty, 0)}</TableCell>
                    <TableCell className="text-right font-mono">{formatNumber(m.summary.stockInQty, 0)}</TableCell>
                    <TableCell className="text-right font-mono">{formatNumber(m.summary.stockOutQty, 0)}</TableCell>
                    <TableCell className="text-right font-mono">{formatNumber(m.summary.closingStockQty, 0)}</TableCell>
                    <TableCell className="text-right font-mono">
                      {m.formatAmount(m.summary.closingStockValue)}
                    </TableCell>
                    <TableCell className="text-right font-mono">{m.formatAmount(m.summary.totalSales)}</TableCell>
                    <TableCell className="text-right font-mono">{m.formatSignedAmount(m.summary.costProfit)}</TableCell>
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
