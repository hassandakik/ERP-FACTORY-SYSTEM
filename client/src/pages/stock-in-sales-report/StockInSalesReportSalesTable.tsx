import { StockReportColumnControls, useStockReportColumnMenus, type StockReportColumn } from "../stock-ledger/stockReportColumnMenus";
import { completeStockFlowRows } from "./stockFlowColumnScope";
import type { GroupedSalesRow } from "./StockInSalesReportDetailModel";
// Extracted from ./StockInSalesReportDetail.tsx
import { PackageMinus } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/formatNumber";
import { breakdownTitle, profitClassName } from "./StockInSalesReportDetailModel";
import type { useStockInSalesReportDetailModel } from "./StockInSalesReportDetailModel";

const COLUMNS: StockReportColumn<GroupedSalesRow>[] = [
  { id: "date", label: "Date", kind: "date", value: (r) => r.activityDate?.slice(0, 10) || null },
  { id: "location", label: "Location(s)", kind: "text", value: (r) => r.locations.map((c) => c.name).join(", ") || null },
  { id: "item", label: "Item", kind: "text", value: (r) => r.stockItemName },
  { id: "qty", label: "Qty", kind: "number", value: (r) => r.quantity },
  { id: "rate", label: "Avg Rate", kind: "number", value: (r) => r.avgRate },
  { id: "value", label: "Value", kind: "number", value: (r) => r.totalValue },
  { id: "profitPerBale", label: "Profit / Bale", kind: "number", value: (r) => r.profitPerBale },
  { id: "totalProfit", label: "Total Profit", kind: "number", value: (r) => r.totalProfit },
];

export function StockInSalesReportSalesTable({ m }: { m: ReturnType<typeof useStockInSalesReportDetailModel> }) {
  const complete = completeStockFlowRows(m.data?.stockOut) && !m.isLoading && !m.isFetching && !m.isError;
  const menus = useStockReportColumnMenus(complete ? m.groupedSales : [], COLUMNS, JSON.stringify([m.filterScope, complete]), "stock-flow-sales");
  const visible = complete ? menus.filteredRows : m.groupedSales;
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2">
        <PackageMinus className="h-5 w-5" />
        <h2 className="text-lg font-semibold">Sales</h2>
        <span className="text-xs text-muted-foreground">{formatNumber(m.groupedSales.length, 0)} item/day totals</span>
      </div>
      {complete ? <StockReportColumnControls menus={menus} note="Grouped values use the original report scope; full report totals and exports are unchanged." /> : !m.isLoading && <p className="text-xs text-muted-foreground">Column filters are unavailable until all detail rows have loaded.</p>}
      <div className="overflow-hidden rounded-xl border">
        <div className="max-h-[520px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
          <Table className="min-w-[1100px]" mobileLayout="cards">
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead>{complete ? menus.render("date", "desktop") : "Date"}</TableHead>
                <TableHead>{complete ? menus.render("location", "desktop") : "Location"}</TableHead>
                <TableHead>{complete ? menus.render("item", "desktop") : "Item"}</TableHead>
                <TableHead className="text-end">{complete ? menus.render("qty", "desktop") : "Qty"}</TableHead>
                <TableHead className="text-end">{complete ? menus.render("rate", "desktop") : "Avg Rate"}</TableHead>
                <TableHead className="text-end">{complete ? menus.render("value", "desktop") : "Value"}</TableHead>
                <TableHead className="text-end">{complete ? menus.render("profitPerBale", "desktop") : "Profit / Bale"}</TableHead>
                <TableHead className="text-end">{complete ? menus.render("totalProfit", "desktop") : "Total Profit"}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {m.isLoading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={8}>
                      <Skeleton className="h-5 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              ) : m.groupedSales.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">
                    No sales found.
                  </TableCell>
                </TableRow>
              ) : (
                <>
                  {visible.map((row) => (
                    <TableRow key={row.key}>
                      <TableCell>{m.displayDate(row.activityDate)}</TableCell>
                      <TableCell
                        className={
                          row.locations.length > 1 ? "cursor-help underline decoration-dotted underline-offset-4" : ""
                        }
                        title={
                          row.locations.length > 1 ? breakdownTitle("Locations / Qty Sold", row.locations) : undefined
                        }
                      >
                        {row.locations.length === 1
                          ? row.locations[0].name
                          : `${formatNumber(row.locations.length, 0)} locations`}
                      </TableCell>
                      <TableCell className="font-medium">{row.stockItemName}</TableCell>
                      <TableCell className="text-end font-mono">{formatNumber(row.quantity, 0)}</TableCell>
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
                  {visible.length === 0 && <TableRow><TableCell colSpan={8} className="py-6 text-center text-muted-foreground">No rows match the column filters.</TableCell></TableRow>}
                  <TableRow className="sticky bottom-0 z-10 border-t-2 bg-muted/95 font-semibold hover:bg-muted/95">
                    <TableCell colSpan={3} className="uppercase tracking-wide">
                      Total
                    </TableCell>
                    <TableCell className="text-end font-mono">{formatNumber(m.salesTotals.quantity, 0)}</TableCell>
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
