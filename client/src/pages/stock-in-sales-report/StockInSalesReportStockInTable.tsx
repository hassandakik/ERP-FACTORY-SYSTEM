import { completeStockFlowRows } from "./stockFlowColumnScope";
// Extracted from ./StockInSalesReportDetail.tsx
import { PackagePlus } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/formatNumber";
import { breakdownTitle } from "./StockInSalesReportDetailModel";
import type { useStockInSalesReportDetailModel } from "./StockInSalesReportDetailModel";
import { useCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { NoMatches } from "@/pages/stock-ledger/columnFilterParts";
import { stockInDetailColumns } from "./stockInSalesColumns";

export function StockInSalesReportStockInTable({ m }: { m: ReturnType<typeof useStockInSalesReportDetailModel> }) {
  const { selectedCompany } = useCompany();
  const complete = completeStockFlowRows(m.data?.stockIn) && !m.isLoading && !m.isFetching && !m.isError;
  const rules = useToolbarColumnRules(
    complete ? m.groupedStockIn : [],
    stockInDetailColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, m.detailScopeKey, complete]),
    "stock-in-detail",
    "Stock in column filters"
  );
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2">
        <PackagePlus className="h-5 w-5" />
        <h2 className="text-lg font-semibold">Container Stock In</h2>
        <span className="text-xs text-muted-foreground">
          {formatNumber(m.groupedStockIn.length, 0)} items · merged across all offloads
        </span>
      </div>
      {rules.controls}
      {!complete && !m.isLoading && <p className="text-xs text-muted-foreground">Column filters unavailable until the complete report is loaded.</p>}
      <div className="overflow-hidden rounded-xl border">
        <div className="max-h-[520px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
          <Table className="min-w-[900px]" mobileLayout="cards">
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead>Date</TableHead>
                <TableHead>Container</TableHead>
                <TableHead>Location</TableHead>
                <TableHead>Item</TableHead>
                <TableHead className="text-end">Qty</TableHead>
                <TableHead className="text-end">Avg Rate</TableHead>
                <TableHead className="text-end">Value</TableHead>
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
                  {rules.noMatches && <NoMatches colSpan={7} />}
                  {(complete ? rules.filteredRows : m.groupedStockIn).map((row) => (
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
