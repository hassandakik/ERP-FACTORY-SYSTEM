import { completeStockFlowRows } from "./stockFlowColumnScope";
// Extracted from ./StockInSalesReportDetail.tsx
import { PackageMinus } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity } from "@/lib/format";
import { breakdownTitle, profitClassName } from "./StockInSalesReportDetailModel";
import type { useStockInSalesReportDetailModel } from "./StockInSalesReportDetailModel";
import { useCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { NoMatches } from "@/pages/stock-ledger/columnFilterParts";
import { salesDetailColumns } from "./stockInSalesColumns";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockInSalesReportCatalog } from "@/i18n/catalog/stock-in-sales-report";

export function StockInSalesReportSalesTable({ m }: { m: ReturnType<typeof useStockInSalesReportDetailModel> }) {
  const { t, tNode } = useModuleTranslation(stockInSalesReportCatalog);
  const { selectedCompany } = useCompany();
  const complete = completeStockFlowRows(m.data?.stockOut) && !m.isLoading && !m.isFetching && !m.isError;
  const rules = useToolbarColumnRules(
    complete ? m.groupedSales : [],
    salesDetailColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, m.detailScopeKey, complete]),
    "stock-out-detail",
    t("stock-in-sales-report.salesColumnFilters")
  );
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2">
        <PackageMinus className="h-5 w-5" />
        <h2 className="text-lg font-semibold">{t("stock-in-sales-report.sales")}</h2>
        <span className="text-xs text-muted-foreground">
          {tNode("stock-in-sales-report.itemDayTotals", { count: formatQuantity(m.groupedSales.length, 0) })}
        </span>
      </div>
      {rules.controls}
      {!complete && !m.isLoading && (
        <p className="text-xs text-muted-foreground">{t("stock-in-sales-report.columnFiltersUnavailableUntil")}</p>
      )}
      <div className="overflow-hidden rounded-xl border">
        <div className="max-h-[520px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
          <Table className="min-w-[1100px]" mobileLayout="cards">
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead>{t("stock-in-sales-report.date")}</TableHead>
                <TableHead>{t("stock-in-sales-report.location")}</TableHead>
                <TableHead>{t("stock-in-sales-report.item")}</TableHead>
                <TableHead className="text-end">{t("stock-in-sales-report.qty")}</TableHead>
                <TableHead className="text-end">{t("stock-in-sales-report.avgRate")}</TableHead>
                <TableHead className="text-end">{t("stock-in-sales-report.value")}</TableHead>
                <TableHead className="text-end">{t("stock-in-sales-report.profitBale")}</TableHead>
                <TableHead className="text-end">{t("stock-in-sales-report.totalProfit")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {m.isLoading ? (
                Array.from({ length: 4 }).map((_, i) => <LoadingRow key={i} />)
              ) : m.groupedSales.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">
                    {t("stock-in-sales-report.noSalesFound")}
                  </TableCell>
                </TableRow>
              ) : (
                <>
                  {rules.noMatches && <NoMatches colSpan={8} />}
                  {(complete ? rules.filteredRows : m.groupedSales).map((row) => (
                    <TableRow key={row.key}>
                      <TableCell>{m.displayDate(row.activityDate)}</TableCell>
                      <SaleLocationsCell locations={row.locations} />
                      <TableCell className="font-medium">{row.stockItemName}</TableCell>
                      <TableCell className="text-end font-mono">{formatQuantity(row.quantity, 0)}</TableCell>
                      <TableCell className="text-end font-mono">{m.rate(row.avgRate)}</TableCell>
                      <TableCell className="text-end font-mono">{m.formatAmount(row.totalValue)}</TableCell>
                      <TableCell className={`text-end font-mono font-medium ${profitClassName(row.profitPerBale)}`}>
                        {m.rate(row.profitPerBale)}
                      </TableCell>
                      <TableCell className={`text-end font-mono font-medium ${profitClassName(row.totalProfit)}`}>
                        {m.formatAmount(row.totalProfit)}
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="sticky bottom-0 z-10 border-t-2 bg-muted/95 font-semibold hover:bg-muted/95">
                    <TableCell colSpan={3} className="uppercase tracking-wide">
                      {t("stock-in-sales-report.total")}
                    </TableCell>
                    <TableCell className="text-end font-mono">{formatQuantity(m.salesTotals.quantity, 0)}</TableCell>
                    <TableCell className="text-end text-muted-foreground">—</TableCell>
                    <TableCell className="text-end font-mono">{m.formatAmount(m.salesTotals.value)}</TableCell>
                    <TableCell className="text-end text-muted-foreground">—</TableCell>
                    <TableCell className={`text-end font-mono ${profitClassName(m.salesTotals.totalProfit)}`}>
                      {m.formatAmount(m.salesTotals.totalProfit)}
                    </TableCell>
                  </TableRow>
                </>
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </section>
  );
}

function LoadingRow() {
  return (
    <TableRow>
      <TableCell colSpan={8}>
        <Skeleton className="h-5 w-full" />
      </TableCell>
    </TableRow>
  );
}

function SaleLocationsCell({ locations }: { locations: Parameters<typeof breakdownTitle>[1] }) {
  const { t } = useModuleTranslation(stockInSalesReportCatalog);
  return (
    <TableCell
      className={locations.length > 1 ? "cursor-help underline decoration-dotted underline-offset-4" : ""}
      title={locations.length > 1 ? breakdownTitle(t("stock-in-sales-report.locationsQtySold"), locations) : undefined}
    >
      {locations.length === 1
        ? locations[0].name
        : t("stock-in-sales-report.locations2", {
            count: String(formatQuantity(locations.length, 0)),
          })}
    </TableCell>
  );
}
