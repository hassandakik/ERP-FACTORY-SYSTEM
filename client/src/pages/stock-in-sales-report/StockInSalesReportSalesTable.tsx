import { completeStockFlowRows } from "./stockFlowColumnScope";
// Extracted from ./StockInSalesReportDetail.tsx
import { PackageMinus } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { formatQuantity } from "@/lib/format";
import { breakdownTitle, profitClassName } from "./StockInSalesReportDetailModel";
import type { useStockInSalesReportDetailModel } from "./StockInSalesReportDetailModel";
import { useCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { FilterNoMatchesMessage } from "@/pages/stock-ledger/columnFilterParts";
import { salesDetailColumns } from "./stockInSalesColumns";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockInSalesReportCatalog, stockInSalesReportText } from "@/i18n/catalog/stock-in-sales-report";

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
          <DataTable
            className="w-full min-w-[1100px]"
            columns={salesTableColumns(m)}
            rows={complete ? rules.filteredRows : m.groupedSales}
            rowKey={(row) => row.key}
            loading={m.isLoading}
            emptyMessage={rules.noMatches ? <FilterNoMatchesMessage /> : t("stock-in-sales-report.noSalesFound")}
            footerWhenEmpty={m.groupedSales.length > 0}
            stickyFooter
          />
        </div>
      </div>
    </section>
  );
}

type SalesModel = ReturnType<typeof useStockInSalesReportDetailModel>;
type SalesRow = SalesModel["groupedSales"][number];

/** Totals are of the whole period, not of the rows left by the column filters. */
function salesTableColumns(m: SalesModel): DataTableColumn<SalesRow>[] {
  const text = stockInSalesReportText;
  const amount = { align: "end", className: "font-mono", footerClassName: "font-mono" } as const;
  const noTotal = { footer: "—", footerClassName: "text-muted-foreground" } as const;
  return [
    {
      id: "date",
      header: text("stock-in-sales-report.date"),
      cell: (row) => m.displayDate(row.activityDate),
      footer: text("stock-in-sales-report.total"),
      footerClassName: "uppercase tracking-wide",
    },
    {
      id: "location",
      header: text("stock-in-sales-report.location"),
      className: (row) =>
        row.locations.length > 1 ? "cursor-help underline decoration-dotted underline-offset-4" : "",
      cellProps: (row) => ({
        title:
          row.locations.length > 1
            ? breakdownTitle(text("stock-in-sales-report.locationsQtySold"), row.locations)
            : undefined,
      }),
      cell: (row) =>
        row.locations.length === 1
          ? row.locations[0].name
          : text("stock-in-sales-report.locations2", { count: String(formatQuantity(row.locations.length, 0)) }),
    },
    {
      id: "item",
      header: text("stock-in-sales-report.item"),
      className: "font-medium",
      cell: (row) => row.stockItemName,
      phone: "title",
    },
    {
      id: "quantity",
      header: text("stock-in-sales-report.qty"),
      cell: (row) => formatQuantity(row.quantity, 0),
      footer: formatQuantity(m.salesTotals.quantity, 0),
      ...amount,
    },
    {
      id: "rate",
      header: text("stock-in-sales-report.avgRate"),
      cell: (row) => m.rate(row.avgRate),
      ...amount,
      ...noTotal,
    },
    {
      id: "value",
      header: text("stock-in-sales-report.value"),
      cell: (row) => m.formatAmount(row.totalValue),
      footer: m.formatAmount(m.salesTotals.value),
      ...amount,
    },
    {
      id: "profit-per-bale",
      header: text("stock-in-sales-report.profitBale"),
      cell: (row) => m.rate(row.profitPerBale),
      ...amount,
      ...noTotal,
      className: (row) => `font-mono font-medium ${profitClassName(row.profitPerBale)}`,
    },
    {
      id: "profit",
      header: text("stock-in-sales-report.totalProfit"),
      cell: (row) => m.formatAmount(row.totalProfit),
      footer: m.formatAmount(m.salesTotals.totalProfit),
      align: "end",
      className: (row) => `font-mono font-medium ${profitClassName(row.totalProfit)}`,
      footerClassName: `font-mono ${profitClassName(m.salesTotals.totalProfit)}`,
    },
  ];
}
