import { StockReportColumnControls, useStockReportColumnMenus, type StockReportColumn } from "../stock-ledger/stockReportColumnMenus";
import { completeStockFlowRows } from "./stockFlowColumnScope";
import type { GroupedStockInRow } from "./StockInSalesReportDetailModel";
// Extracted from ./StockInSalesReportDetail.tsx
import { PackagePlus } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/formatNumber";
import { breakdownTitle } from "./StockInSalesReportDetailModel";
import type { useStockInSalesReportDetailModel } from "./StockInSalesReportDetailModel";

const COLUMNS: StockReportColumn<GroupedStockInRow>[] = [
  { id: "date", label: "Date(s)", kind: "text", value: (r) => r.dates.map((d) => d.slice(0, 10)).join(", ") || null },
  { id: "container", label: "Container(s)", kind: "text", value: (r) => r.containers.map((c) => c.name).join(", ") || null },
  { id: "location", label: "Location(s)", kind: "text", value: (r) => r.locations.map((c) => c.name).join(", ") || null },
  { id: "item", label: "Item", kind: "text", value: (r) => r.stockItemName },
  { id: "qty", label: "Qty", kind: "number", value: (r) => r.quantity },
  { id: "rate", label: "Avg Rate", kind: "number", value: (r) => r.avgRate },
  { id: "value", label: "Value", kind: "number", value: (r) => r.totalValue },
];

export function StockInSalesReportStockInTable({ m }: { m: ReturnType<typeof useStockInSalesReportDetailModel> }) {
  const complete = completeStockFlowRows(m.data?.stockIn) && !m.isLoading && !m.isFetching && !m.isError;
  const menus = useStockReportColumnMenus(complete ? m.groupedStockIn : [], COLUMNS, JSON.stringify([m.filterScope, complete]), "stock-flow-in");
  const visible = complete ? menus.filteredRows : m.groupedStockIn;
  const scope = m.data?.stockIn;
  const partial = !!scope && !completeStockFlowRows(scope);
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2">
        <PackagePlus className="h-5 w-5" />
        <h2 className="text-lg font-semibold">Container Stock In</h2>
        <span className="text-xs text-muted-foreground">
          {formatNumber(m.groupedStockIn.length, 0)} items · {partial ? "loaded offloads only" : "merged across all offloads"}
        </span>
      </div>
      {complete ? <StockReportColumnControls menus={menus} note="Grouped values use the original report scope; full report totals and exports are unchanged." /> : !m.isLoading && <p className="text-xs text-muted-foreground">Column filters are unavailable until all detail rows have loaded.</p>}
      {partial && <p role="alert" className="text-sm text-destructive">Incomplete stock-in detail: showing {scope?.rows.length} of {scope?.total} source rows. Narrow the report period; these grouped amounts are not complete totals.</p>}
      <div className="overflow-hidden rounded-xl border">
        <div className="max-h-[520px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
          <Table className="min-w-[900px]" mobileLayout="cards">
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead>{complete ? menus.render("date", "desktop") : "Date"}</TableHead>
                <TableHead>{complete ? menus.render("container", "desktop") : "Container"}</TableHead>
                <TableHead>{complete ? menus.render("location", "desktop") : "Location"}</TableHead>
                <TableHead>{complete ? menus.render("item", "desktop") : "Item"}</TableHead>
                <TableHead className="text-end">{complete ? menus.render("qty", "desktop") : "Qty"}</TableHead>
                <TableHead className="text-end">{complete ? menus.render("rate", "desktop") : "Avg Rate"}</TableHead>
                <TableHead className="text-end">{complete ? menus.render("value", "desktop") : "Value"}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {m.isLoading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={7}>
                      <Skeleton className="h-5 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              ) : m.groupedStockIn.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground">
                    No direct container offloads found.
                  </TableCell>
                </TableRow>
              ) : (
                <>
                  {visible.map((row) => (
                    <TableRow key={row.key}>
                      <TableCell
                        title={
                          row.dates.length > 1 ? `Offloaded on:\n${row.dates.map(m.displayDate).join("\n")}` : undefined
                        }
                        className={
                          row.dates.length > 1 ? "cursor-help underline decoration-dotted underline-offset-4" : ""
                        }
                      >
                        {row.dates.length === 1 ? m.displayDate(row.dates[0]) : `${row.dates.length} dates`}
                      </TableCell>
                      <TableCell
                        className="cursor-help font-mono underline decoration-dotted underline-offset-4"
                        title={breakdownTitle("Containers / Qty", row.containers)}
                      >
                        {formatNumber(row.containers.length, 0)}{" "}
                        {row.containers.length === 1 ? "container" : "containers"}
                      </TableCell>
                      <TableCell
                        className={
                          row.locations.length > 1 ? "cursor-help underline decoration-dotted underline-offset-4" : ""
                        }
                        title={row.locations.length > 1 ? breakdownTitle("Locations / Qty", row.locations) : undefined}
                      >
                        {row.locations.length === 1
                          ? row.locations[0].name
                          : `${formatNumber(row.locations.length, 0)} locations`}
                      </TableCell>
                      <TableCell className="font-medium">{row.stockItemName}</TableCell>
                      <TableCell className="text-end font-mono">{formatNumber(row.quantity, 0)}</TableCell>
                      <TableCell className="text-end font-mono">{m.rate(row.avgRate)}</TableCell>
                      <TableCell className="text-end font-mono">{m.formatAmount(row.totalValue)}</TableCell>
                    </TableRow>
                  ))}
                  {visible.length === 0 && <TableRow><TableCell colSpan={7} className="py-6 text-center text-muted-foreground">No rows match the column filters.</TableCell></TableRow>}
                  <TableRow className="sticky bottom-0 z-10 border-t-2 bg-muted/95 font-semibold hover:bg-muted/95">
                    <TableCell colSpan={4} className="uppercase tracking-wide">
                      Total
                    </TableCell>
                    <TableCell className="text-end font-mono">{formatNumber(m.stockInTotals.quantity, 0)}</TableCell>
                    <TableCell className="text-end text-muted-foreground">—</TableCell>
                    <TableCell className="text-end font-mono">{m.formatAmount(m.stockInTotals.value)}</TableCell>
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
