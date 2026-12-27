import type { GroupedStockInRow } from "@/pages/stock-in-sales-report/StockInSalesReportDetailModelHelpers";
import type { DataTableColumn } from "@/components/ui/data-table";
import { completeStockFlowRows } from "./stockFlowColumnScope";
// Extracted from ./StockInSalesReportDetail.tsx
import { PackagePlus } from "lucide-react";

import { DataTable } from "@/components/ui/data-table";

import { formatQuantity } from "@/lib/format";
import { breakdownTitle } from "./StockInSalesReportDetailModel";
import type { useStockInSalesReportDetailModel } from "./StockInSalesReportDetailModel";
import { useCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";

import { stockInDetailColumns } from "./stockInSalesColumns";
import { FilterNoMatchesMessage } from "@/pages/stock-ledger/columnFilterParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  stockInSalesReportCatalog,
  stockInSalesReportText,
  StockInSalesReportMessage,
} from "@/i18n/catalog/stock-in-sales-report";

const CONTAINER_TO_ITEM_COLUMNS: DataTableColumn<GroupedStockInRow>[] = [
  {
    id: "container",
    get header() {
      return stockInSalesReportText("stock-in-sales-report.container");
    },
    className: "cursor-help font-mono underline decoration-dotted underline-offset-4",
    cellProps: (row) => ({
      title: breakdownTitle(stockInSalesReportText("stock-in-sales-report.containersQty"), row.containers),
    }),
    cell: (row) => (
      <>
        {formatQuantity(row.containers.length, 0)}{" "}
        {row.containers.length === 1 ? (
          <StockInSalesReportMessage k="stock-in-sales-report.container2" />
        ) : (
          <StockInSalesReportMessage k="stock-in-sales-report.containers" />
        )}
      </>
    ),
  },
  {
    id: "location",
    get header() {
      return stockInSalesReportText("stock-in-sales-report.location");
    },
    className: (row) => (row.locations.length > 1 ? "cursor-help underline decoration-dotted underline-offset-4" : ""),
    cellProps: (row) => ({
      title:
        row.locations.length > 1
          ? breakdownTitle(stockInSalesReportText("stock-in-sales-report.locationsQty"), row.locations)
          : undefined,
    }),
    cell: (row) =>
      row.locations.length === 1 ? row.locations[0].name : `${formatQuantity(row.locations.length, 0)} locations`,
  },
  {
    id: "item",
    get header() {
      return stockInSalesReportText("stock-in-sales-report.item");
    },
    className: "font-medium",
    cell: (row) => row.stockItemName,
  },
];

export function StockInSalesReportStockInTable({ m }: { m: ReturnType<typeof useStockInSalesReportDetailModel> }) {
  const { t, tNode } = useModuleTranslation(stockInSalesReportCatalog);
  const { selectedCompany } = useCompany();
  const complete = completeStockFlowRows(m.data?.stockIn) && !m.isLoading && !m.isFetching && !m.isError;
  const rules = useToolbarColumnRules(
    complete ? m.groupedStockIn : [],
    stockInDetailColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, m.detailScopeKey, complete]),
    "stock-in-detail",
    t("stock-in-sales-report.stockInColumnFilters")
  );
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2">
        <PackagePlus className="h-5 w-5" />
        <h2 className="text-lg font-semibold">{t("stock-in-sales-report.containerStockIn")}</h2>
        <span className="text-xs text-muted-foreground">
          {tNode("stock-in-sales-report.itemsMergedAcrossAll", { count: formatQuantity(m.groupedStockIn.length, 0) })}
        </span>
      </div>
      {rules.controls}
      {!complete && !m.isLoading && (
        <p className="text-xs text-muted-foreground">{t("stock-in-sales-report.columnFiltersUnavailableUntil")}</p>
      )}
      <div className="overflow-hidden rounded-xl border">
        <div className="max-h-[520px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
          <DataTable
            stickyFooter
            footerWhenEmpty={rules.noMatches}
            columns={[
              {
                id: "date",
                header: t("stock-in-sales-report.date"),
                className: (row) =>
                  row.dates.length > 1 ? "cursor-help underline decoration-dotted underline-offset-4" : "",
                cellProps: (row) => ({
                  title:
                    row.dates.length > 1
                      ? `${t("stock-in-sales-report.offloadedOn")}\n${row.dates.map(m.displayDate).join("\n")}`
                      : undefined,
                }),
                cell: (row) =>
                  row.dates.length === 1
                    ? m.displayDate(row.dates[0])
                    : t("stock-in-sales-report.datesCount", { count: row.dates.length }),
                footer: t("stock-in-sales-report.total"),
                footerClassName: "uppercase tracking-wide",
              },
              ...CONTAINER_TO_ITEM_COLUMNS,
              {
                id: "qty",
                header: t("stock-in-sales-report.qty"),
                numeric: true,
                className: "font-mono",
                cell: (row) => formatQuantity(row.quantity, 0),
                footer: formatQuantity(m.stockInTotals.quantity, 0),
                footerClassName: "font-mono",
              },
              {
                id: "avgRate",
                header: t("stock-in-sales-report.avgRate"),
                numeric: true,
                className: "font-mono",
                cell: (row) => m.rate(row.avgRate),
                footer: "—",
                footerClassName: "text-muted-foreground",
              },
              {
                id: "value",
                header: t("stock-in-sales-report.value"),
                numeric: true,
                className: "font-mono",
                cell: (row) => m.formatAmount(row.totalValue),
                footer: m.formatAmount(m.stockInTotals.value),
                footerClassName: "font-mono",
              },
            ]}
            rows={complete ? rules.filteredRows : m.groupedStockIn}
            rowKey={(row) => row.key}
            loading={m.isLoading}
            emptyMessage={
              m.groupedStockIn.length === 0 ? (
                t("stock-in-sales-report.noDirectContainerOffloads")
              ) : rules.noMatches ? (
                <FilterNoMatchesMessage />
              ) : undefined
            }
            minimumWidth="900px"
          />
        </div>
      </div>
    </section>
  );
}
