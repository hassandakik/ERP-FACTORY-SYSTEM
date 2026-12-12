import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Card, CardContent } from "@/components/ui/card";
import { SearchField } from "@/components/ui/search-field";
import { TableHead, TableRow } from "@/components/ui/table";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Building2 } from "lucide-react";
import { summaryForCompany } from "./salesReportComparisonModel";
import { useSalesReportComparisonModel } from "./useSalesReportComparisonState";
import { SalesReportComparisonHeader } from "./SalesReportComparisonHeader";

export default function SalesReportComparison() {
  const sc = useSalesReportComparisonModel();

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <SalesReportComparisonHeader sc={sc} />

      <div className="flex-1 overflow-auto pt-3 sm:p-6">
        {!sc.enabled ? (
          <div className="flex flex-col items-center justify-center h-64 text-center text-muted-foreground gap-3">
            <Building2 className="h-10 w-10 opacity-30" />
            <p className="text-base font-medium">Select at least 2 companies to compare</p>
            <p className="text-sm">Use the "Select Companies" button above</p>
          </div>
        ) : (
          <>
            {/* Summary cards */}
            <div className="flex flex-wrap gap-3 mb-6">
              {sc.displayCompanies.map((c) => {
                const { totalSales, totalProfit } = summaryForCompany(sc.tableData, c.code);
                return (
                  <Card key={c.code} className="flex-1 min-w-44">
                    <CardContent className="p-4">
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                        {c.name}
                      </p>
                      <p className="font-mono text-lg font-bold">{sc.fmt(totalSales)}</p>
                      <p
                        className={`font-mono text-sm ${totalProfit >= 0 ? "text-success-soft-foreground" : "text-destructive"}`}
                      >
                        {totalProfit >= 0 ? "+" : ""}
                        {sc.fmt(totalProfit)}
                      </p>
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            {/* Search */}
            <div className="mb-4">
              <SearchField
                placeholder="Search items..."
                value={sc.search}
                onValueChange={sc.setSearch}
                wrapperClassName="w-full sm:max-w-72"
                data-testid="input-search"
              />
            </div>

            {sc.columnRules.controls}

            {sc.isFetching && !sc.isLoading && (
              <div className="h-0.5 w-full bg-muted overflow-hidden mb-3 rounded-full">
                <div className="h-full bg-primary w-1/2 rounded-full animate-pulse" />
              </div>
            )}

            {sc.isLoading ? (
              <LoadingState title="Loading comparison data…" className="py-16" />
            ) : sc.isError && sc.rawItems.length === 0 ? (
              <ErrorState onAction={() => void sc.refetch()} actionLabel="Try again" className="py-16" />
            ) : sc.tableData.length === 0 ? (
              <EmptyState
                title={
                  sc.columnRules.noMatches
                    ? "No items match the column filters"
                    : "No data found for the selected filters"
                }
                className="py-16"
              />
            ) : (
              <DataTable
                rows={sc.tableData}
                rowKey={(row) => row.stockItemCode}
                rowProps={(row) => ({ "data-testid": `row-item-${row.stockItemCode}` })}
                stickyFirstColumn
                headerRows={
                  <TableRow>
                    <TableHead colSpan={2}>
                      <span className="sr-only">Item</span>
                    </TableHead>
                    {sc.displayCompanies.map((c) => (
                      <TableHead
                        key={c.code}
                        colSpan={3}
                        className="text-center border-s uppercase tracking-wide text-xs"
                      >
                        {c.name}
                      </TableHead>
                    ))}
                    <TableHead className="border-s">
                      <span className="sr-only">AI Result</span>
                    </TableHead>
                  </TableRow>
                }
                columns={[
                  {
                    id: "item",
                    header: "Item",
                    phone: "title",
                    headerClassName: "min-w-[200px]",
                    className: "font-medium",
                    cell: (row) => row.stockItemName,
                  },
                  {
                    id: "group",
                    header: "Group",
                    phone: "subtitle",
                    headerClassName: "w-36",
                    cell: (row) =>
                      row.stockGroupName ? (
                        <Badge variant="secondary" className="text-xs">
                          {row.stockGroupName}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground text-xs">—</span>
                      ),
                  },
                  ...sc.displayCompanies.flatMap((c): DataTableColumn<(typeof sc.tableData)[number]>[] => [
                    {
                      id: `${c.code}-qty`,
                      header: "Qty Sold",
                      label: `${c.name} · Qty Sold`,
                      headerClassName: "border-s font-normal",
                      className: (row) =>
                        row.byCompany[c.code]
                          ? "border-s font-mono text-sm"
                          : "border-s text-muted-foreground text-center text-xs",
                      cell: (row) => {
                        const entry = row.byCompany[c.code];
                        return entry ? sc.fmtQty(entry.totalQty) : "—";
                      },
                    },
                    {
                      id: `${c.code}-avg`,
                      header: "Av Price",
                      label: `${c.name} · Av Price`,
                      headerClassName: "font-normal",
                      className: (row) =>
                        row.byCompany[c.code]
                          ? "font-mono text-sm text-muted-foreground"
                          : "text-muted-foreground text-center text-xs",
                      cell: (row) => {
                        const entry = row.byCompany[c.code];
                        return entry ? sc.fmtAvgPrice(entry.totalSales, entry.totalQty) : "—";
                      },
                    },
                    {
                      id: `${c.code}-profit`,
                      header: "Profit",
                      label: `${c.name} · Profit`,
                      headerClassName: "font-normal",
                      className: (row) => (row.byCompany[c.code] ? "" : "text-muted-foreground text-center text-xs"),
                      cell: (row) => {
                        const entry = row.byCompany[c.code];
                        return entry ? sc.profitCell(entry.costProfit) : "—";
                      },
                    },
                  ]),
                  {
                    id: "ai",
                    header: "AI Result",
                    phone: "wide",
                    headerClassName: "min-w-[220px] border-s",
                    className: "border-s",
                    cell: (row) => sc.aiResultCell(row),
                  },
                ]}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
