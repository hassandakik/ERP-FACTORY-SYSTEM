// Extracted from ./StockInSalesReport.tsx
import { ChevronRight, TrendingDown } from "lucide-react";
import { ErpListTable } from "@/erp-core";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity } from "@/lib/format";
import type { useStockInSalesReportSummaryModel } from "./StockInSalesReportSummaryModel";
import { useMemo } from "react";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { NoMatches } from "@/pages/stock-ledger/columnFilterParts";
import { stockInSalesPeriodColumns } from "./stockInSalesColumns";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockInSalesReportCatalog } from "@/i18n/catalog/stock-in-sales-report";

export function StockInSalesReportPeriodTable({ m }: { m: ReturnType<typeof useStockInSalesReportSummaryModel> }) {
  const { t } = useModuleTranslation(stockInSalesReportCatalog);
  const { complete, rules } = usePeriodFilters(m);
  return (
    <div className="space-y-2">
      {rules.controls}
      <p className="mb-3 text-xs text-muted-foreground">
        {m.grouping === "daily"
          ? t("stock-in-sales-report.dailyStockMovementAnd")
          : m.grouping === "yearly"
            ? t("stock-in-sales-report.yearlyStockMovementAnd")
            : t("stock-in-sales-report.monthlyStockMovementAnd")}
      </p>
      <div className="overflow-hidden rounded-xl border max-sm:overflow-visible max-sm:border-0">
        <div className="overflow-x-auto">
          <ErpListTable
            pageKey="stock-in-sales-report"
            companyId={m.selectedCompany?.id}
            className="min-w-[900px]"
            mobileLayout="cards"
            scrollLabel={t("stock-in-sales-report.stockAndSalesReporting")}
          >
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead>{m.periodColumnLabel}</TableHead>
                <TableHead className="text-end">{t("stock-in-sales-report.opening")}</TableHead>
                <TableHead className="text-end">{t("stock-in-sales-report.stockIn")}</TableHead>
                <TableHead className="text-end">{t("stock-in-sales-report.stockOut")}</TableHead>
                <TableHead className="text-end">{t("stock-in-sales-report.stockInHand")}</TableHead>
                <TableHead className="text-end">{t("stock-in-sales-report.stockValue")}</TableHead>
                <TableHead className="text-end">{t("stock-in-sales-report.sales")}</TableHead>
                <TableHead className="text-end">{t("stock-in-sales-report.grossProfit")}</TableHead>
                <TableHead className="w-8">
                  <span className="sr-only">{t("stock-in-sales-report.openDetails")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {m.isLoading ? (
                Array.from({ length: 6 }).map((_, index) => renderTableRow(index))
              ) : m.isError ? (
                <TableRow>
                  <TableCell colSpan={9}>
                    <PeriodLoadError message={m.error?.message} onRetry={voidAsync(() => m.refetch())} />
                  </TableCell>
                </TableRow>
              ) : m.rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="py-10 text-center text-sm text-muted-foreground">
                    {t("stock-in-sales-report.noStockOrSales")}
                  </TableCell>
                </TableRow>
              ) : (
                <>
                  {rules.noMatches && <NoMatches colSpan={9} />}
                  {(complete ? rules.filteredRows : m.rows).map((row) => {
                    const profitClass = buildProfitClass(row);
                    return (
                      <TableRow
                        key={row.periodKey}
                        className="cursor-pointer hover:bg-muted/40"
                        onClick={() => m.openDetail(row)}
                      >
                        <TableCell className="py-3 font-medium">{m.formatPeriodLabel(row)}</TableCell>
                        <TableCell className="text-end font-mono">{formatQuantity(row.openingStockQty, 0)}</TableCell>
                        <TableCell className="text-end font-mono">{formatQuantity(row.stockInQty, 0)}</TableCell>
                        <TableCell className="text-end font-mono">{formatQuantity(row.stockOutQty, 0)}</TableCell>
                        <TableCell className="text-end font-mono font-semibold">
                          {formatQuantity(row.closingStockQty, 0)}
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
                  <TableRow className="bg-muted/40 font-semibold hover:bg-muted/40">
                    <TableCell className="text-xs uppercase tracking-wide text-muted-foreground">
                      {t("stock-in-sales-report.total")}
                    </TableCell>
                    <TableCell className="text-end font-mono">{formatQuantity(m.summary.openingStockQty, 0)}</TableCell>
                    <TableCell className="text-end font-mono">{formatQuantity(m.summary.stockInQty, 0)}</TableCell>
                    <TableCell className="text-end font-mono">{formatQuantity(m.summary.stockOutQty, 0)}</TableCell>
                    <TableCell className="text-end font-mono">{formatQuantity(m.summary.closingStockQty, 0)}</TableCell>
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

function buildProfitClass(row: import("./StockInSalesReportSummaryModelModel").StockInSalesRow) {
  return row.costProfit > 0
    ? "text-success-soft-foreground"
    : row.costProfit < 0
      ? "text-destructive-soft-foreground"
      : "text-muted-foreground";
}

function renderTableRow(index: number) {
  return (
    <TableRow key={index}>
      {Array.from({ length: 9 }).map((__, cellIndex) => (
        <TableCell key={cellIndex}>
          <Skeleton className={`h-4 ${cellIndex === 0 ? "w-28" : "ms-auto w-20"}`} />
        </TableCell>
      ))}
    </TableRow>
  );
}

function usePeriodFilters(m: ReturnType<typeof useStockInSalesReportSummaryModel>) {
  const { t } = useModuleTranslation(stockInSalesReportCatalog);
  const columns = useMemo(
    () => stockInSalesPeriodColumns(m.grouping, m.periodColumnLabel),
    [m.grouping, m.periodColumnLabel]
  );
  const complete = m.reportRowsComplete && !m.isLoading && !m.isFetching && !m.isError;
  const rules = useToolbarColumnRules(
    complete ? m.rows : [],
    columns,
    JSON.stringify([m.filterScope, m.reportRowsComplete, m.isFetching, m.isError]),
    "stock-in-sales-periods",
    t("stock-in-sales-report.stockAndSalesColumn")
  );
  return { complete, rules };
}

function PeriodLoadError({ message, onRetry }: { message: string | undefined; onRetry: () => void }) {
  const { t } = useModuleTranslation(stockInSalesReportCatalog);
  return (
    <div className="flex flex-col items-center gap-3 py-10 text-center">
      <TrendingDown className="h-6 w-6 text-destructive" />
      <p className="text-sm font-medium">{t("stock-in-sales-report.unableToLoadThe2")}</p>
      <p className="text-xs text-muted-foreground">{message}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t("stock-in-sales-report.retry")}
      </Button>
    </div>
  );
}
