import {
  StockReportColumnControls,
  useStockReportColumnMenus,
  type StockReportColumn,
} from "../stock-ledger/stockReportColumnMenus";
import { completeStockFlowRows } from "./stockFlowColumnScope";
import type { StockAdjustmentRow, StockInSalesReportDetailModel } from "./StockInSalesReportDetailModel";
import { useBackToParent } from "@/hooks/use-back-to-parent";
import { PackagePlus, RefreshCw, TrendingDown } from "lucide-react";

import { PageHeader } from "@/components/PageHeader";
import { ErpReportExportMenu, ErpReportPrintFooter } from "@/erp-core";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { formatQuantity } from "@/lib/format";
import { useStockInSalesReportDetailModel } from "./StockInSalesReportDetailModel";
import { StockInSalesReportStockInTable } from "./StockInSalesReportStockInTable";
import { StockInSalesReportSalesTable } from "./StockInSalesReportSalesTable";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  stockInSalesReportCatalog,
  stockInSalesReportText,
  StockInSalesReportMessage,
} from "@/i18n/catalog/stock-in-sales-report";

const ADJUSTMENT_COLUMNS: StockReportColumn<StockAdjustmentRow>[] = [
  {
    id: "date",
    get label() {
      return stockInSalesReportText("stock-in-sales-report.date");
    },
    kind: "date",
    value: (r) => r.activityDate?.slice(0, 10) || null,
  },
  {
    id: "voucher",
    get label() {
      return stockInSalesReportText("stock-in-sales-report.voucher");
    },
    kind: "text",
    value: (r) => r.voucherNumber,
  },
  {
    id: "type",
    get label() {
      return stockInSalesReportText("stock-in-sales-report.type");
    },
    kind: "text",
    value: (r) => r.adjustmentType,
  },
  {
    id: "direction",
    get label() {
      return stockInSalesReportText("stock-in-sales-report.direction");
    },
    kind: "text",
    value: (r) =>
      r.direction === "In"
        ? stockInSalesReportText("stock-in-sales-report.stockIn")
        : stockInSalesReportText("stock-in-sales-report.stockOut"),
  },
  {
    id: "location",
    get label() {
      return stockInSalesReportText("stock-in-sales-report.location");
    },
    kind: "text",
    value: (r) => r.locationName,
  },
  {
    id: "item",
    get label() {
      return stockInSalesReportText("stock-in-sales-report.item");
    },
    kind: "text",
    value: (r) => r.stockItemName,
  },
  {
    id: "qty",
    get label() {
      return stockInSalesReportText("stock-in-sales-report.qty");
    },
    kind: "number",
    value: (r) => r.quantity,
  },
  {
    id: "rate",
    get label() {
      return stockInSalesReportText("stock-in-sales-report.rate");
    },
    kind: "number",
    value: (r) => r.unitRate,
  },
  {
    id: "value",
    get label() {
      return stockInSalesReportText("stock-in-sales-report.value");
    },
    kind: "number",
    value: (r) => r.totalValue,
  },
];

function QtyValueCard({ label, qty, value }: { label: string; qty: string; value: string }) {
  const { t } = useModuleTranslation(stockInSalesReportCatalog);
  return (
    <div className="flex min-h-[98px] flex-col rounded-xl border bg-muted/20 px-3.5 py-3">
      <p className="text-[12px] font-medium leading-none text-muted-foreground">{label}</p>
      <div className="mt-auto grid grid-cols-2 gap-3 pt-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground/80">
            {t("stock-in-sales-report.qty")}
          </p>
          <p className="mt-1 whitespace-nowrap font-mono text-[17px] font-semibold leading-none tracking-tight tabular-nums">
            {qty}
          </p>
        </div>
        <div className="min-w-0 text-end">
          <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground/80">
            {t("stock-in-sales-report.value")}
          </p>
          <p className="mt-1 whitespace-nowrap font-mono text-[15px] font-semibold leading-none tracking-tight tabular-nums 2xl:text-[16px]">
            {value}
          </p>
        </div>
      </div>
    </div>
  );
}

function FigureCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-h-[98px] flex-col rounded-xl border bg-muted/20 px-3.5 py-3">
      <p className="text-[12px] font-medium leading-none text-muted-foreground">{label}</p>
      <p className="mt-auto whitespace-nowrap pt-3 font-mono text-[19px] font-semibold leading-none tracking-tight tabular-nums">
        {value}
      </p>
    </div>
  );
}

function StockFlowSummary({ m }: { m: ReturnType<typeof useStockInSalesReportDetailModel> }) {
  const { t } = useModuleTranslation(stockInSalesReportCatalog);
  return (
    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      {m.isError ? null : m.isLoading ? (
        Array.from({ length: 6 }).map((_, index) => <Skeleton key={index} className="h-[98px] rounded-xl" />)
      ) : (
        <>
          <QtyValueCard
            label={t("stock-in-sales-report.openingStock")}
            qty={formatQuantity(m.summary.openingStockQty, 0)}
            value={m.roundedMoney(m.summary.openingStockValue)}
          />
          <FigureCard label={t("stock-in-sales-report.stockInQty")} value={formatQuantity(m.summary.stockInQty, 0)} />
          <FigureCard label={t("stock-in-sales-report.stockOut")} value={formatQuantity(m.summary.stockOutQty, 0)} />
          <QtyValueCard
            label={t("stock-in-sales-report.closingInHand")}
            qty={formatQuantity(m.summary.closingStockQty, 0)}
            value={m.roundedMoney(m.summary.closingStockValue)}
          />
          <FigureCard label={t("stock-in-sales-report.grossProfit")} value={m.roundedMoney(m.summary.costProfit)} />
          <FigureCard
            label={t("stock-in-sales-report.avgProfitBale")}
            value={m.roundedMoney(m.summary.avgProfitPerBale)}
          />
        </>
      )}
    </div>
  );
}

export default function StockInSalesReportDetail() {
  const { t, tNode } = useModuleTranslation(stockInSalesReportCatalog);
  const back = useBackToParent("/stock-in-sales-report");
  const m = useStockInSalesReportDetailModel();
  const adjustmentsComplete = completeStockFlowRows(m.data?.adjustments) && !m.isLoading && !m.isFetching && !m.isError;
  const adjustmentMenus = useStockReportColumnMenus(
    adjustmentsComplete ? m.adjustmentRows : [],
    ADJUSTMENT_COLUMNS,
    JSON.stringify([m.filterScope, adjustmentsComplete]),
    "stock-flow-adjustments"
  );
  const visibleAdjustments = adjustmentsComplete ? adjustmentMenus.filteredRows : m.adjustmentRows;

  if (!m.startDate || !m.endDate) {
    return (
      <div className="w-full min-w-0 max-w-full p-0 sm:p-6">
        <PageHeader title={t("stock-in-sales-report.stockFlowDetails")} />
        <p className="mt-3 text-sm text-muted-foreground">{t("stock-in-sales-report.aValidReportPeriod")}</p>
        <Button className="mt-4" variant="outline" onClick={back}>
          {t("stock-in-sales-report.backToReport")}
        </Button>
      </div>
    );
  }

  const renderStockFlow = () => {
    if (m.isError) return stockFlowError(m);
    return (
      <>
        <StockInSalesReportStockInTable m={m} />

        <section className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <PackagePlus className="h-5 w-5" />
            <h2 className="text-lg font-semibold">{t("stock-in-sales-report.stockAdjustments")}</h2>
            <span className="text-xs text-muted-foreground">
              {tNode("stock-in-sales-report.linesInOut", {
                count: formatQuantity(m.adjustmentRows.length, 0),
                inQty: formatQuantity(m.adjustmentTotals.inQty, 0),
                outQty: formatQuantity(m.adjustmentTotals.outQty, 0),
              })}
            </span>
          </div>
          {adjustmentsComplete ? (
            <StockReportColumnControls menus={adjustmentMenus} phoneBreakpoint="sm" />
          ) : (
            !m.isLoading && (
              <p className="text-xs text-muted-foreground">{t("stock-in-sales-report.columnFiltersRequireThe")}</p>
            )
          )}
          <div className="overflow-hidden rounded-xl border">
            <div className="max-h-[420px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
              <DataTable
                className="w-full min-w-[1050px]"
                columns={ADJUSTMENT_COLUMNS.map((column) => ({
                  id: column.id,
                  header: column.label,
                  headerMenu: adjustmentsComplete ? adjustmentMenus.render(column.id, "desktop") : undefined,
                  align: column.kind === "number" ? "end" : "start",
                  ...adjustmentCells(m)[column.id],
                }))}
                rows={visibleAdjustments}
                rowKey={(row) => row.id}
                loading={m.isLoading}
                emptyMessage={
                  adjustmentMenus.active
                    ? t("stock-in-sales-report.noAdjustmentsMatchThe")
                    : t("stock-in-sales-report.noStockAdjustmentsFound")
                }
              />
            </div>
          </div>
        </section>
        <StockInSalesReportSalesTable m={m} />
      </>
    );
  };
  const renderErpReportPrintFooter = () => (
    <div className="w-full min-w-0 max-w-full space-y-6 p-0 sm:p-6">
      <PageHeader
        title={t("stock-in-sales-report.stockFlowDetails")}
        meta={
          <span>
            {m.periodLabel}
            {m.selectedCompany?.name ? ` · ${m.selectedCompany.name}` : ""}
          </span>
        }
      >
        <ErpReportExportMenu
          size="sm"
          className="gap-2 print:hidden"
          busy={m.isExporting}
          disabled={m.isLoading || m.isFetching || m.isError || !m.data}
          options={[
            {
              id: "stock-flow-excel",
              label: t("stock-in-sales-report.exportExcel"),
              kind: "excel",
              onSelect: m.exportExcel,
            },
            {
              id: "stock-flow-print",
              label: t("stock-in-sales-report.print"),
              kind: "print",
              onSelect: () => window.print(),
            },
          ]}
        />
      </PageHeader>

      <StockFlowSummary m={m} />

      {m.isFetching && !m.isLoading && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground print:hidden">
          <RefreshCw className="h-3.5 w-3.5 animate-spin" /> {t("stock-in-sales-report.refreshingDetails")}
        </div>
      )}

      {renderStockFlow()}

      {(m.data?.stockIn.truncated || m.data?.stockOut.truncated || m.data?.adjustments?.truncated) && (
        <p className="text-xs text-warning-soft-foreground">{t("stock-in-sales-report.detailDataIsIncomplete")}</p>
      )}

      <ErpReportPrintFooter
        title={t("stock-in-sales-report.stockFlowDetails")}
        companyName={m.selectedCompany?.name}
        fromDate={m.startDate}
        toDate={m.endDate}
      />
    </div>
  );
  return renderErpReportPrintFooter();
}

function stockFlowError(m: ReturnType<typeof useStockInSalesReportDetailModel>) {
  return (
    <div className="rounded-xl border border-destructive/30 p-8 text-center">
      <TrendingDown className="mx-auto h-6 w-6 text-destructive" />
      <p className="mt-3 text-sm font-medium">
        <StockInSalesReportMessage k="stock-in-sales-report.unableToLoadDetails" />
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{m.error?.message}</p>
      <Button variant="outline" size="sm" className="mt-4" onClick={voidAsync(() => m.refetch())}>
        <StockInSalesReportMessage k="stock-in-sales-report.retry" />
      </Button>
    </div>
  );
}
type AdjustmentLook = Pick<DataTableColumn<StockAdjustmentRow>, "cell" | "className" | "phone">;

/** What each adjustment column shows, by column id. */
const adjustmentCells = (m: StockInSalesReportDetailModel): Record<string, AdjustmentLook> => ({
  date: { cell: (row) => m.displayDate(row.activityDate) },
  voucher: { cell: (row) => row.voucherNumber, className: "font-mono" },
  type: { cell: (row) => row.adjustmentType },
  direction: {
    cell: (row) => (
      <StockInSalesReportMessage
        k={row.direction === "In" ? "stock-in-sales-report.stockIn" : "stock-in-sales-report.stockOut"}
      />
    ),
    className: "font-medium",
  },
  location: { cell: (row) => row.locationName },
  item: { cell: (row) => row.stockItemName, className: "font-medium", phone: "title" },
  qty: { cell: (row) => formatQuantity(row.quantity, 0), className: "font-mono" },
  rate: { cell: (row) => m.rate(row.unitRate), className: "font-mono" },
  value: { cell: (row) => m.formatAmount(row.totalValue), className: "font-mono" },
});
