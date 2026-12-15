import {
  StockReportColumnControls,
  useStockReportColumnMenus,
  type StockReportColumn,
} from "../stock-ledger/stockReportColumnMenus";
import { completeStockFlowRows } from "./stockFlowColumnScope";
import type { StockAdjustmentRow } from "./StockInSalesReportDetailModel";
import { useLocation } from "wouter";
import { PackagePlus, RefreshCw, TrendingDown } from "lucide-react";

import { PageHeader } from "@/components/PageHeader";
import { ErpReportExportMenu, ErpReportPrintFooter } from "@/erp-core";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/formatNumber";
import { useStockInSalesReportDetailModel } from "./StockInSalesReportDetailModel";
import { StockInSalesReportStockInTable } from "./StockInSalesReportStockInTable";
import { StockInSalesReportSalesTable } from "./StockInSalesReportSalesTable";
import { voidAsync } from "@/lib/voidAsync";

const ADJUSTMENT_COLUMNS: StockReportColumn<StockAdjustmentRow>[] = [
  { id: "date", label: "Date", kind: "date", value: (r) => r.activityDate?.slice(0, 10) || null },
  { id: "voucher", label: "Voucher", kind: "text", value: (r) => r.voucherNumber },
  { id: "type", label: "Type", kind: "text", value: (r) => r.adjustmentType },
  {
    id: "direction",
    label: "Direction",
    kind: "text",
    value: (r) => (r.direction === "In" ? "Stock In" : "Stock Out"),
  },
  { id: "location", label: "Location", kind: "text", value: (r) => r.locationName },
  { id: "item", label: "Item", kind: "text", value: (r) => r.stockItemName },
  { id: "qty", label: "Qty", kind: "number", value: (r) => r.quantity },
  { id: "rate", label: "Rate", kind: "number", value: (r) => r.unitRate },
  { id: "value", label: "Value", kind: "number", value: (r) => r.totalValue },
];

export default function StockInSalesReportDetail() {
  const [, navigate] = useLocation();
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
      <div className="container mx-auto p-0 sm:p-6">
        <PageHeader title="Stock Flow Details" />
        <p className="mt-3 text-sm text-muted-foreground">A valid report period is required.</p>
        <Button className="mt-4" variant="outline" onClick={() => navigate("/stock-in-sales-report")}>
          Back to report
        </Button>
      </div>
    );
  }

  return (
    <div className="container mx-auto space-y-6 p-0 sm:p-6">
      <PageHeader
        title="Stock Flow Details"
        onBack={() => window.history.back()}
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
            { id: "stock-flow-excel", label: "Export Excel", kind: "excel", onSelect: m.exportExcel },
            { id: "stock-flow-print", label: "Print", kind: "print", onSelect: () => window.print() },
          ]}
        />
      </PageHeader>

      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {m.isError ? null : m.isLoading ? (
          Array.from({ length: 6 }).map((_, index) => <Skeleton key={index} className="h-[98px] rounded-xl" />)
        ) : (
          <>
            <div className="flex min-h-[98px] flex-col rounded-xl border bg-muted/20 px-3.5 py-3">
              <p className="text-[12px] font-medium leading-none text-muted-foreground">Opening Stock</p>
              <div className="mt-auto grid grid-cols-2 gap-3 pt-3">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground/80">Qty</p>
                  <p className="mt-1 whitespace-nowrap font-mono text-[17px] font-semibold leading-none tracking-tight tabular-nums">
                    {formatNumber(m.summary.openingStockQty, 0)}
                  </p>
                </div>
                <div className="min-w-0 text-end">
                  <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground/80">Value</p>
                  <p className="mt-1 whitespace-nowrap font-mono text-[15px] font-semibold leading-none tracking-tight tabular-nums 2xl:text-[16px]">
                    {m.roundedMoney(m.summary.openingStockValue)}
                  </p>
                </div>
              </div>
            </div>
            <div className="flex min-h-[98px] flex-col rounded-xl border bg-muted/20 px-3.5 py-3">
              <p className="text-[12px] font-medium leading-none text-muted-foreground">Stock In Qty</p>
              <p className="mt-auto whitespace-nowrap pt-3 font-mono text-[19px] font-semibold leading-none tracking-tight tabular-nums">
                {formatNumber(m.summary.stockInQty, 0)}
              </p>
            </div>
            <div className="flex min-h-[98px] flex-col rounded-xl border bg-muted/20 px-3.5 py-3">
              <p className="text-[12px] font-medium leading-none text-muted-foreground">Stock Out</p>
              <p className="mt-auto whitespace-nowrap pt-3 font-mono text-[19px] font-semibold leading-none tracking-tight tabular-nums">
                {formatNumber(m.summary.stockOutQty, 0)}
              </p>
            </div>
            <div className="flex min-h-[98px] flex-col rounded-xl border bg-muted/20 px-3.5 py-3">
              <p className="text-[12px] font-medium leading-none text-muted-foreground">Closing / In Hand</p>
              <div className="mt-auto grid grid-cols-2 gap-3 pt-3">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground/80">Qty</p>
                  <p className="mt-1 whitespace-nowrap font-mono text-[17px] font-semibold leading-none tracking-tight tabular-nums">
                    {formatNumber(m.summary.closingStockQty, 0)}
                  </p>
                </div>
                <div className="min-w-0 text-end">
                  <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground/80">Value</p>
                  <p className="mt-1 whitespace-nowrap font-mono text-[15px] font-semibold leading-none tracking-tight tabular-nums 2xl:text-[16px]">
                    {m.roundedMoney(m.summary.closingStockValue)}
                  </p>
                </div>
              </div>
            </div>
            <div className="flex min-h-[98px] flex-col rounded-xl border bg-muted/20 px-3.5 py-3">
              <p className="text-[12px] font-medium leading-none text-muted-foreground">Gross Profit</p>
              <p className="mt-auto whitespace-nowrap pt-3 font-mono text-[19px] font-semibold leading-none tracking-tight tabular-nums">
                {m.roundedMoney(m.summary.costProfit)}
              </p>
            </div>
            <div className="flex min-h-[98px] flex-col rounded-xl border bg-muted/20 px-3.5 py-3">
              <p className="text-[12px] font-medium leading-none text-muted-foreground">Avg Profit / Bale</p>
              <p className="mt-auto whitespace-nowrap pt-3 font-mono text-[19px] font-semibold leading-none tracking-tight tabular-nums">
                {m.roundedMoney(m.summary.avgProfitPerBale)}
              </p>
            </div>
          </>
        )}
      </div>

      {m.isFetching && !m.isLoading && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground print:hidden">
          <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Refreshing details
        </div>
      )}

      {m.isError ? (
        <div className="rounded-xl border border-destructive/30 p-8 text-center">
          <TrendingDown className="mx-auto h-6 w-6 text-destructive" />
          <p className="mt-3 text-sm font-medium">Unable to load details</p>
          <p className="mt-1 text-xs text-muted-foreground">{m.error?.message}</p>
          <Button variant="outline" size="sm" className="mt-4" onClick={voidAsync(() => m.refetch())}>
            Retry
          </Button>
        </div>
      ) : (
        <>
          <StockInSalesReportStockInTable m={m} />

          <section className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <PackagePlus className="h-5 w-5" />
              <h2 className="text-lg font-semibold">Stock Adjustments</h2>
              <span className="text-xs text-muted-foreground">
                {formatNumber(m.adjustmentRows.length, 0)} lines · In {formatNumber(m.adjustmentTotals.inQty, 0)} · Out{" "}
                {formatNumber(m.adjustmentTotals.outQty, 0)}
              </span>
            </div>
            {adjustmentsComplete ? (
              <StockReportColumnControls menus={adjustmentMenus} />
            ) : (
              !m.isLoading && (
                <p className="text-xs text-muted-foreground">Column filters require the complete adjustment report.</p>
              )
            )}
            <div className="overflow-hidden rounded-xl border">
              <div className="max-h-[420px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
                <Table className="min-w-[1050px]" mobileLayout="cards">
                  <TableHeader>
                    <TableRow className="bg-muted/40 hover:bg-muted/40">
                      <TableHead>{adjustmentsComplete ? adjustmentMenus.render("date", "desktop") : "Date"}</TableHead>
                      <TableHead>
                        {adjustmentsComplete ? adjustmentMenus.render("voucher", "desktop") : "Voucher"}
                      </TableHead>
                      <TableHead>{adjustmentsComplete ? adjustmentMenus.render("type", "desktop") : "Type"}</TableHead>
                      <TableHead>
                        {adjustmentsComplete ? adjustmentMenus.render("direction", "desktop") : "Direction"}
                      </TableHead>
                      <TableHead>
                        {adjustmentsComplete ? adjustmentMenus.render("location", "desktop") : "Location"}
                      </TableHead>
                      <TableHead>{adjustmentsComplete ? adjustmentMenus.render("item", "desktop") : "Item"}</TableHead>
                      <TableHead className="text-end">
                        {adjustmentsComplete ? adjustmentMenus.render("qty", "desktop") : "Qty"}
                      </TableHead>
                      <TableHead className="text-end">
                        {adjustmentsComplete ? adjustmentMenus.render("rate", "desktop") : "Rate"}
                      </TableHead>
                      <TableHead className="text-end">
                        {adjustmentsComplete ? adjustmentMenus.render("value", "desktop") : "Value"}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {m.isLoading ? (
                      Array.from({ length: 3 }).map((_, i) => (
                        <TableRow key={i}>
                          <TableCell colSpan={9}>
                            <Skeleton className="h-5 w-full" />
                          </TableCell>
                        </TableRow>
                      ))
                    ) : visibleAdjustments.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={9} className="py-8 text-center text-sm text-muted-foreground">
                          {adjustmentMenus.active
                            ? "No adjustments match the column filters."
                            : "No stock adjustments found."}
                        </TableCell>
                      </TableRow>
                    ) : (
                      visibleAdjustments.map((row) => (
                        <TableRow key={row.id}>
                          <TableCell>{m.displayDate(row.activityDate)}</TableCell>
                          <TableCell className="font-mono">{row.voucherNumber}</TableCell>
                          <TableCell>{row.adjustmentType}</TableCell>
                          <TableCell className="font-medium">
                            {row.direction === "In" ? "Stock In" : "Stock Out"}
                          </TableCell>
                          <TableCell>{row.locationName}</TableCell>
                          <TableCell className="font-medium">{row.stockItemName}</TableCell>
                          <TableCell className="text-end font-mono">{formatNumber(row.quantity, 0)}</TableCell>
                          <TableCell className="text-end font-mono">{m.rate(row.unitRate)}</TableCell>
                          <TableCell className="text-end font-mono">{m.formatAmount(row.totalValue)}</TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          </section>

          <StockInSalesReportSalesTable m={m} />
        </>
      )}

      {(m.data?.stockIn.truncated || m.data?.stockOut.truncated || m.data?.adjustments?.truncated) && (
        <p className="text-xs text-warning-soft-foreground">
          Detail data is incomplete. Refresh or narrow the reporting period before exporting.
        </p>
      )}

      <ErpReportPrintFooter
        title="Stock Flow Details"
        companyName={m.selectedCompany?.name}
        fromDate={m.startDate}
        toDate={m.endDate}
      />
    </div>
  );
}
