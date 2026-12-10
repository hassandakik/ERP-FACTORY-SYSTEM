// Extracted from ./SalesReportLegacy.tsx
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TrendingUp, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatNumber } from "@/lib/formatNumber";
import { ErrorState } from "@/components/ui/page-state";
import type { useSalesReportLegacyModel } from "./SalesReportLegacyModel";
import { useMemo } from "react";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { NoMatches } from "@/pages/stock-ledger/columnFilterParts";
import { salesReportGroupColumns } from "./salesReportGroupColumns";

export function SalesReportGroupedTable({ sr }: { sr: ReturnType<typeof useSalesReportLegacyModel> }) {
  const multi = sr.isMultiCompanyMode;
  const columns = useMemo(() => salesReportGroupColumns(sr.grouping, multi), [sr.grouping, multi]);
  const rules = useToolbarColumnRules(
    sr.isLoading || sr.isError ? [] : sr.filteredGroupedData,
    columns,
    // A new report request is a new dataset: its rules start empty.
    [sr.selectedCompany?.id ?? "none", multi ? "all" : "one", sr.reportScopeKey].join("|"),
    "sales-report-groups",
    "Sales report column filters"
  );
  return (
    <div className="space-y-2">
      {rules.controls}
      <p className="text-xs text-muted-foreground mb-3">
        Sales by {sr.grouping.charAt(0).toUpperCase() + sr.grouping.slice(1)}
        {sr.filteredGroupedData.length > 0 &&
          ` · ${sr.filteredGroupedData.length} row${sr.filteredGroupedData.length !== 1 ? "s" : ""}`}
        {" · "}Click any row to drill in
      </p>
      <div className="border rounded-xl overflow-hidden max-sm:overflow-visible max-sm:border-0">
        <div className="overflow-x-auto">
          <Table mobileLayout="cards">
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="text-xs h-9 font-semibold">Date</TableHead>
                <TableHead className="text-xs h-9 font-semibold text-end hidden sm:table-cell">Items</TableHead>
                <TableHead className="text-xs h-9 font-semibold text-end">Qty</TableHead>
                <TableHead className="text-xs h-9 font-semibold text-end">Total Sales</TableHead>
                <TableHead className="text-xs h-9 font-semibold text-end hidden sm:table-cell">Cost Price</TableHead>
                <TableHead className="text-xs h-9 font-semibold text-end hidden sm:table-cell">Cost Profit</TableHead>
                <TableHead className="text-xs h-9 font-semibold text-end hidden sm:table-cell">
                  Hassan's Price
                </TableHead>
                <TableHead className="text-xs h-9 font-semibold text-end hidden sm:table-cell">
                  Hassan's Profit
                </TableHead>
                <TableHead className="text-xs h-9 w-8"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sr.isLoading ? (
                [...Array(6)].map((_, i) => (
                  <TableRow key={i}>
                    <TableCell>
                      <Skeleton className="h-4 w-24" />
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <Skeleton className="h-4 w-8 ms-auto" />
                    </TableCell>
                    <TableCell>
                      <Skeleton className="h-4 w-10 ms-auto" />
                    </TableCell>
                    <TableCell>
                      <Skeleton className="h-4 w-20 ms-auto" />
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <Skeleton className="h-4 w-20 ms-auto" />
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <Skeleton className="h-4 w-16 ms-auto" />
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <Skeleton className="h-4 w-20 ms-auto" />
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <Skeleton className="h-4 w-16 ms-auto" />
                    </TableCell>
                    <TableCell></TableCell>
                  </TableRow>
                ))
              ) : sr.isError ? (
                <TableRow>
                  <TableCell colSpan={8}>
                    <ErrorState
                      title="Sales report unavailable"
                      description="The sales data could not be loaded for this period."
                      actionLabel="Retry report"
                      onAction={() => void sr.refetchReport()}
                    />
                  </TableCell>
                </TableRow>
              ) : sr.filteredGroupedData.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9}>
                    <div className="flex flex-col items-center gap-2 py-10 text-center">
                      <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
                        <TrendingUp className="h-5 w-5 text-muted-foreground" />
                      </div>
                      <p className="text-sm font-medium">No sales found</p>
                      <p className="text-xs text-muted-foreground">Try adjusting your date range or filters</p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                <>
                  {rules.noMatches && <NoMatches colSpan={9} />}
                  {rules.filteredRows.map((group) => (
                    <TableRow
                      key={group.date}
                      data-testid={`row-sale-${group.date}`}
                      className={`cursor-pointer hover:bg-muted/40${sr.selectedRowDate === group.date ? " bg-muted/40" : ""}`}
                      onClick={() => sr.handleRowClick(group)}
                    >
                      <TableCell className="font-medium py-3">
                        <div className="flex items-center gap-2">
                          {group.displayDate}
                          {group.hasMixedSales ? (
                            <Badge
                              variant="secondary"
                              className="text-xs no-default-active-elevate bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300"
                            >
                              Credit + Cash
                            </Badge>
                          ) : group.isCreditSale ? (
                            <Badge
                              variant="secondary"
                              className="text-xs no-default-active-elevate bg-warning-soft text-warning-soft-foreground"
                            >
                              Credit
                            </Badge>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="py-3 text-end font-mono text-sm hidden sm:table-cell">
                        {formatNumber(group.itemCount, 0)}
                      </TableCell>
                      <TableCell className="py-3 text-end font-mono text-sm">
                        {formatNumber(group.totalQty, 0)}
                      </TableCell>
                      <TableCell className="py-3 text-end font-mono text-sm">
                        {sr.formatAmount(group.totalSales)}
                      </TableCell>
                      <TableCell className="py-3 text-end font-mono text-sm text-muted-foreground hidden sm:table-cell">
                        {sr.formatAmount(group.totalCost)}
                      </TableCell>
                      <TableCell
                        className={`py-3 text-end font-mono text-sm font-semibold hidden sm:table-cell ${group.costProfit >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
                      >
                        {group.costProfit < 0 ? "-" : ""}
                        {sr.formatAmount(Math.abs(group.costProfit))}
                      </TableCell>
                      <TableCell className="py-3 text-end font-mono text-sm text-muted-foreground hidden sm:table-cell">
                        {sr.formatAmount(group.totalConfiguredCost)}
                      </TableCell>
                      <TableCell
                        className={`py-3 text-end font-mono text-sm font-semibold hidden sm:table-cell ${group.configuredProfit >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
                      >
                        {group.configuredProfit < 0 ? "-" : ""}
                        {sr.formatAmount(Math.abs(group.configuredProfit))}
                      </TableCell>
                      <TableCell className="py-3">
                        <ChevronRight className="h-4 w-4 text-muted-foreground rtl:-scale-x-100" />
                      </TableCell>
                    </TableRow>
                  ))}
                  {/* Totals Row: the report's server totals, not the column-filtered rows */}
                  <TableRow className="bg-muted/40 hover:bg-muted/40 font-semibold">
                    <TableCell className="py-3 text-xs uppercase tracking-wide text-muted-foreground">Total</TableCell>
                    <TableCell className="py-3 text-end font-mono text-sm hidden sm:table-cell">
                      {formatNumber(sr.totals.itemCount, 0)}
                    </TableCell>
                    <TableCell className="py-3 text-end font-mono text-sm">
                      {formatNumber(sr.totals.totalQty, 0)}
                    </TableCell>
                    <TableCell className="py-3 text-end font-mono text-sm">
                      {sr.formatAmount(sr.totals.totalSales)}
                    </TableCell>
                    <TableCell className="py-3 text-end font-mono text-sm hidden sm:table-cell">
                      {sr.formatAmount(sr.totals.totalCost)}
                    </TableCell>
                    <TableCell
                      className={`py-3 text-end font-mono text-sm hidden sm:table-cell ${sr.totals.costProfit >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
                    >
                      {sr.totals.costProfit < 0 ? "-" : ""}
                      {sr.formatAmount(Math.abs(sr.totals.costProfit))}
                    </TableCell>
                    <TableCell className="py-3 text-end font-mono text-sm hidden sm:table-cell">
                      {sr.formatAmount(sr.totals.totalConfiguredCost)}
                    </TableCell>
                    <TableCell
                      className={`py-3 text-end font-mono text-sm hidden sm:table-cell ${sr.totals.configuredProfit >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
                    >
                      {sr.totals.configuredProfit < 0 ? "-" : ""}
                      {sr.formatAmount(Math.abs(sr.totals.configuredProfit))}
                    </TableCell>
                    <TableCell></TableCell>
                  </TableRow>
                </>
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
