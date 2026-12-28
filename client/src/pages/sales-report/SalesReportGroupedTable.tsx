// Extracted from ./SalesReportLegacy.tsx
import { CodeLabel } from "@/components/CodeLabel";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TrendingUp, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatQuantity } from "@/lib/format";
import { ErrorState } from "@/components/ui/page-state";
import type { useSalesReportLegacyModel } from "./SalesReportLegacyModel";
import { useMemo } from "react";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { NoMatches } from "@/pages/stock-ledger/columnFilterParts";
import { cn } from "@/lib/utils";
import { TABLE_CLASS, TOOLBAR_CLASS } from "./salesReportStyles";
import { salesReportGroupColumns } from "./salesReportGroupColumns";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog, SalesReportMessage } from "@/i18n/catalog/sales-report";

export function SalesReportGroupedTable({ sr }: { sr: ReturnType<typeof useSalesReportLegacyModel> }) {
  const { t, tNode } = useModuleTranslation(salesReportCatalog);
  const multi = sr.isMultiCompanyMode;
  const columns = useMemo(() => salesReportGroupColumns(sr.grouping, multi), [sr.grouping, multi]);
  const rules = useToolbarColumnRules(
    sr.isLoading || sr.isError ? [] : sr.filteredGroupedData,
    columns,
    // A new report request is a new dataset: its rules start empty.
    [sr.selectedCompany?.id ?? "none", multi ? "all" : "one", sr.reportScopeKey].join("|"),
    "sales-report-groups",
    t("sales-report.salesReportColumnFilters")
  );
  const renderTableCell = () => (
    <TableRow className="bg-muted/40 hover:bg-muted/40 font-semibold">
      <TableCell className="py-3 text-xs uppercase tracking-wide text-muted-foreground">
        {t("sales-report.total")}
      </TableCell>
      <TableCell className="py-3 text-end text-sm hidden sm:table-cell">
        {formatQuantity(sr.totals.itemCount, 0)}
      </TableCell>
      <TableCell className="py-3 text-end text-sm">{formatQuantity(sr.totals.totalQty, 0)}</TableCell>
      <TableCell className="py-3 text-end text-sm">{sr.formatAmount(sr.totals.totalSales)}</TableCell>
      <TableCell className="py-3 text-end text-sm hidden sm:table-cell">
        {sr.formatAmount(sr.totals.totalCost)}
      </TableCell>
      <TableCell
        className={`py-3 text-end text-sm hidden sm:table-cell ${sr.totals.costProfit >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
      >
        {sr.totals.costProfit < 0 ? "-" : ""}
        {sr.formatAmount(Math.abs(sr.totals.costProfit))}
      </TableCell>
      <TableCell className="py-3 text-end text-sm hidden sm:table-cell">
        {sr.formatAmount(sr.totals.totalConfiguredCost)}
      </TableCell>
      <TableCell
        className={`py-3 text-end text-sm hidden sm:table-cell ${sr.totals.configuredProfit >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
      >
        {sr.totals.configuredProfit < 0 ? "-" : ""}
        {sr.formatAmount(Math.abs(sr.totals.configuredProfit))}
      </TableCell>
      <TableCell></TableCell>
    </TableRow>
  );
  return (
    <div className="space-y-2">
      <div className={TOOLBAR_CLASS}>{rules.controls}</div>
      <p className="text-xs text-muted-foreground mb-3">
        {tNode("sales-report.salesByClickAny", {
          value: <CodeLabel code={sr.grouping} />,
          value2:
            sr.filteredGroupedData.length > 0 &&
            ` ${t("sales-report.rows", { count: sr.filteredGroupedData.length, count2: sr.filteredGroupedData.length })}`,
        })}
      </p>
      <div
        className={cn(
          "overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-border/60 max-sm:overflow-visible max-sm:bg-transparent max-sm:shadow-none max-sm:ring-0",
          TABLE_CLASS
        )}
      >
        <div className="overflow-x-auto">
          <Table mobileLayout="cards">
            {renderTableHeader()}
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
                      title={t("sales-report.salesReportUnavailable")}
                      description={t("sales-report.theSalesDataCould")}
                      actionLabel={t("sales-report.retryReport")}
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
                      <p className="text-sm font-medium">{t("sales-report.noSalesFound")}</p>
                      <p className="text-xs text-muted-foreground">{t("sales-report.tryAdjustingYourDate")}</p>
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
                            <Badge variant="info" className="text-xs no-default-active-elevate">
                              {t("sales-report.creditCash")}
                            </Badge>
                          ) : group.isCreditSale ? (
                            <CreditSaleBadge />
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="py-3 text-end text-sm hidden sm:table-cell">
                        {formatQuantity(group.itemCount, 0)}
                      </TableCell>
                      <TableCell className="py-3 text-end text-sm">{formatQuantity(group.totalQty, 0)}</TableCell>
                      <TableCell className="py-3 text-end text-sm">{sr.formatAmount(group.totalSales)}</TableCell>
                      <TableCell className="py-3 text-end text-sm text-muted-foreground hidden sm:table-cell">
                        {sr.formatAmount(group.totalCost)}
                      </TableCell>
                      <TableCell
                        className={`py-3 text-end text-sm font-semibold hidden sm:table-cell ${group.costProfit >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
                      >
                        {group.costProfit < 0 ? "-" : ""}
                        {sr.formatAmount(Math.abs(group.costProfit))}
                      </TableCell>
                      <TableCell className="py-3 text-end text-sm text-muted-foreground hidden sm:table-cell">
                        {sr.formatAmount(group.totalConfiguredCost)}
                      </TableCell>
                      <TableCell
                        className={`py-3 text-end text-sm font-semibold hidden sm:table-cell ${group.configuredProfit >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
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
                  {renderTableCell()}
                </>
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
function CreditSaleBadge() {
  const { t } = useModuleTranslation(salesReportCatalog);
  return (
    <Badge
      variant="secondary"
      className="text-xs no-default-active-elevate bg-warning-soft text-warning-soft-foreground"
    >
      {t("sales-report.credit")}
    </Badge>
  );
}

function renderTableHeader() {
  return (
    <TableHeader>
      <TableRow className="bg-muted/40 hover:bg-muted/40">
        <TableHead className="text-xs h-9 font-semibold">
          <SalesReportMessage k="sales-report.date" />
        </TableHead>
        <TableHead className="text-xs h-9 font-semibold text-end hidden sm:table-cell">
          <SalesReportMessage k="sales-report.items" />
        </TableHead>
        <TableHead className="text-xs h-9 font-semibold text-end">
          <SalesReportMessage k="sales-report.qty" />
        </TableHead>
        <TableHead className="text-xs h-9 font-semibold text-end">
          <SalesReportMessage k="sales-report.totalSales" />
        </TableHead>
        <TableHead className="text-xs h-9 font-semibold text-end hidden sm:table-cell">
          <SalesReportMessage k="sales-report.costPrice" />
        </TableHead>
        <TableHead className="text-xs h-9 font-semibold text-end hidden sm:table-cell">
          <SalesReportMessage k="sales-report.costProfit" />
        </TableHead>
        <TableHead className="text-xs h-9 font-semibold text-end hidden sm:table-cell">
          <SalesReportMessage k="sales-report.hassanSPrice" />
        </TableHead>
        <TableHead className="text-xs h-9 font-semibold text-end hidden sm:table-cell">
          <SalesReportMessage k="sales-report.hassanSProfit" />
        </TableHead>
        <TableHead className="text-xs h-9 w-8"></TableHead>
      </TableRow>
    </TableHeader>
  );
}
