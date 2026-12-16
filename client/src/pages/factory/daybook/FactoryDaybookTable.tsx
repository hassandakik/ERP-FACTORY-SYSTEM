/**
 * Condensed Factory Daybook table in the shared Daybook frame: the ERP Daybook's
 * results bar, table shell, condensed Date/Type | Count | Total table, states
 * and pagination. Factory keeps its own grouping — one date separator row, one
 * collapsible row per (date, txType, currency) group and the expanded entry
 * rows underneath — and its own per-entry actions.
 *
 * The "Total" figures disappear entirely when ERP cost permissions hide
 * daybook amounts.
 */
import { Fragment, useEffect, useMemo } from "react";
import { ChevronDown, ChevronRight, Eye } from "lucide-react";
import { DaybookResults, DaybookTableState } from "@/components/daybook/DaybookFrame";
import { DirectoryChunks } from "@/components/DirectoryChunks";
import { PaginationBar } from "@/components/PaginationBar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core";
import { useClientTablePagination } from "@/hooks/use-client-table-pagination";
import {
  formatDaybookOriginal,
  formatDaybookViewAmount,
  sumDaybookViewAmounts,
  type DaybookMoney,
} from "./daybookViewMoney";
import { normalizeAccountingCurrencyAlias } from "@shared/currencyCatalog";
import type { UsdReportProjection } from "@/lib/usdReportProjection";
import { formatTxType, getFactoryTxTypeBadge, mergeBaleEntries } from "./daybookUtils";
import { FactoryDaybookEntryRow } from "./FactoryDaybookEntryRow";
import type { CondensedRow, FactoryDaybookModel } from "./useFactoryDaybookModel";

/** Groups shown per page; one group is one transaction type on one day. */
const GROUPS_PER_PAGE = 100;
// Groups render as several table bodies; each carries the table body styling.
const BODY_CLASS = "text-foreground dark:[&_td]:border-border/70 dark:[&_tr]:border-border/70";

function groupMoney(row: CondensedRow): DaybookMoney[] {
  return row.entries?.length
    ? row.entries
    : [
        {
          currencyCode: row.currencyCode,
          amountCurrency: row.totalAmountCurrency,
          amountUsd: row.totalAmountUsd,
        },
      ];
}

function ViewingEquivalent({ rows, projection }: { rows: readonly CondensedRow[]; projection?: UsdReportProjection }) {
  if (
    !projection ||
    rows.every((row) => normalizeAccountingCurrencyAlias(row.currencyCode) === projection.currencyCode)
  )
    return null;
  const value = sumDaybookViewAmounts(rows.flatMap(groupMoney), projection);
  return (
    <span
      className="block text-xs text-muted-foreground whitespace-nowrap tabular-nums"
      data-testid="daybook-view-equivalent"
    >
      View: {formatDaybookViewAmount(value, projection)}
    </span>
  );
}

function BaleSummaryRow({ row, model }: { row: CondensedRow; model: FactoryDaybookModel }) {
  return (
    <TableRow className="bg-muted/20">
      <TableCell className="sticky start-0 z-10 bg-inherit ps-16 text-sm">
        {row.count} bale{row.count !== 1 ? "s" : ""}
      </TableCell>
      <TableCell />
      <TableCell className="text-end">
        <div className="flex items-center justify-end gap-1">
          {model.showAmounts && (
            <span className="whitespace-nowrap font-mono text-sm font-medium tabular-nums">
              {formatDaybookOriginal(row.totalAmountCurrency, row.currencyCode)}
              <ViewingEquivalent rows={[row]} projection={model.exportProjection} />
            </span>
          )}
          {row.entries.length > 0 && (
            <Button
              size="icon"
              variant="ghost"
              className="h-6 w-6"
              title="View details"
              aria-label="View details"
              onClick={(e) => {
                e.stopPropagation();
                model.setViewEntry(mergeBaleEntries(row.entries));
              }}
              data-testid="button-view-bale-summary"
            >
              <Eye className="h-3 w-3" />
            </Button>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}

function CondensedGroupRows({ row, model }: { row: CondensedRow; model: FactoryDaybookModel }) {
  const isExpanded = model.expandedRowKey === row.key;
  const { variant, className } = getFactoryTxTypeBadge(row.txType);
  const toggle = () => model.setExpandedRowKey(isExpanded ? null : row.key);
  return (
    <>
      <TableBody className={BODY_CLASS}>
        <TableRow
          data-testid={`row-condensed-${row.date}-${row.txType}`}
          // The whole row stays a mouse target; keyboard and screen-reader users get a real
          // disclosure button in the first cell. aria-expanded is not valid on a plain table
          // row (only treegrid rows), which the axe browser scan reports as aria-conditional-attr.
          onClick={toggle}
          className="cursor-pointer hover:bg-muted/40"
        >
          <TableCell className="sticky start-0 z-10 bg-inherit ps-10">
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                toggle();
              }}
              aria-expanded={isExpanded}
              data-testid={`button-toggle-condensed-${row.date}-${row.txType}`}
              className="flex min-w-0 items-center gap-2 rounded-sm text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {isExpanded ? (
                <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-3 w-3 shrink-0 text-muted-foreground rtl:-scale-x-100" aria-hidden="true" />
              )}
              <Badge variant={variant} className={className}>
                {formatTxType(row.txType)}
              </Badge>
              <span className="sr-only"> on {row.date}</span>
            </button>
          </TableCell>
          <TableCell className="text-end font-mono text-sm text-muted-foreground tabular-nums">{row.count}</TableCell>
          <TableCell className="text-end font-mono font-medium tabular-nums">
            {model.showAmounts && (
              <>
                {formatDaybookOriginal(row.totalAmountCurrency, row.currencyCode)}
                {row.currencyCode !== "USD" && <div className="text-xs text-muted-foreground">{row.currencyCode}</div>}
                <ViewingEquivalent rows={[row]} projection={model.exportProjection} />
              </>
            )}
          </TableCell>
        </TableRow>
      </TableBody>
      {isExpanded && row.txType === "BALE_STOCK_ENTRY" && (
        <TableBody className={BODY_CLASS}>
          <BaleSummaryRow row={row} model={model} />
        </TableBody>
      )}
      {isExpanded && row.txType !== "BALE_STOCK_ENTRY" && (
        <DirectoryChunks
          table
          columns={3}
          chunkClassName={BODY_CLASS}
          count={row.entries.length}
          render={(start, end) =>
            row.entries
              .slice(start, end)
              .map((entry) => <FactoryDaybookEntryRow key={entry.id} entry={entry} model={model} />)
          }
        />
      )}
    </>
  );
}

function groupsByDate(rows: CondensedRow[]) {
  const dateGroups = new Map<string, CondensedRow[]>();
  for (const row of rows) {
    let dayRows = dateGroups.get(row.date);
    if (!dayRows) {
      dayRows = [];
      dateGroups.set(row.date, dayRows);
    }
    dayRows.push(row);
  }
  return dateGroups;
}

function currencyTotalsByDate(rows: CondensedRow[]) {
  const days = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const totals = days.get(row.date) ?? new Map<string, number>();
    totals.set(row.currencyCode, (totals.get(row.currencyCode) ?? 0) + row.totalAmountCurrency);
    days.set(row.date, totals);
  }
  // Each day lists its currencies in a stable order.
  return new Map([...days].map(([date, totals]) => [date, [...totals].sort(([a], [b]) => a.localeCompare(b))]));
}

export function FactoryDaybookTable({ model }: { model: FactoryDaybookModel }) {
  const { isLoading, isError, error, refetch, filteredEntries, condensedRows, hasActiveFilters, showAmounts } = model;
  const { periodFilter, txTypeFilter, statusFilter, searchQuery } = model;
  const pagination = useClientTablePagination(condensedRows.length, GROUPS_PER_PAGE);
  const { resetPage } = pagination;
  useEffect(() => {
    resetPage();
  }, [resetPage, periodFilter.fromDate, periodFilter.toDate, txTypeFilter, statusFilter, searchQuery]);

  const { paginate } = pagination;
  const dateGroups = useMemo(() => groupsByDate(paginate(condensedRows)), [paginate, condensedRows]);
  const dayTotals = useMemo(() => currencyTotalsByDate(condensedRows), [condensedRows]);
  const allDateGroups = useMemo(() => groupsByDate(condensedRows), [condensedRows]);
  const showState = isLoading || isError || filteredEntries.length === 0;

  return (
    <DaybookResults
      description="All factory transactions in one view"
      count={
        filteredEntries.length > 0 ? `${condensedRows.length} group${condensedRows.length === 1 ? "" : "s"}` : undefined
      }
      footer={
        !showState && (
          <PaginationBar
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={condensedRows.length}
            pageSize={pagination.pageSize}
            onPageChange={pagination.setPage}
            noun="groups"
          />
        )
      }
    >
      {showState ? (
        <DaybookTableState
          isLoading={isLoading}
          errorMessage={
            isError ? (error instanceof Error ? error.message : "The factory daybook could not be loaded.") : null
          }
          onRetry={() => void refetch()}
          isEmpty={filteredEntries.length === 0}
          emptyTitle={hasActiveFilters ? "No transactions found matching your filters." : "No transactions found"}
          emptyDescription={
            hasActiveFilters ? undefined : "Factory transactions will appear here as you perform operations"
          }
          emptyAction={
            hasActiveFilters ? (
              <Button variant="outline" onClick={model.clearFilters} data-testid="button-clear-filters-empty">
                Clear Filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ErpListTable
          pageKey="factory-daybook-condensed"
          className="text-foreground dark:[&_td]:border-border/70 dark:[&_tr]:border-border/70"
          scrollLabel="Condensed factory daybook"
          // Phones restack rows as cards; the Factory phone regression forbids sideways table scroll.
          mobileLayout="cards"
          wrapperClassName="max-h-[calc(100dvh-220px)]"
        >
          <TableHeader className="sticky top-0 z-20 bg-muted [&_th]:bg-muted [&_th]:text-foreground/90">
            <TableRow>
              <TableHead className="sticky start-0 z-10 bg-muted ps-4">
                <span className="inline-flex items-center gap-1">
                  {model.columnHeaders?.render("date", "desktop") ?? "Date"} /{" "}
                  {model.columnHeaders?.render("type", "desktop") ?? "Type"}
                </span>
              </TableHead>
              <TableHead className="text-end">Count</TableHead>
              <TableHead className="text-end">
                {showAmounts ? "Total" : <span className="sr-only">Actions</span>}
              </TableHead>
            </TableRow>
          </TableHeader>
          {Array.from(dateGroups.entries()).map(([date, rows]) => (
            <Fragment key={date}>
              <DaybookDateSummary {...{ date, model, dayTotals, allDateGroups }} />
              {rows.map((row) => (
                <CondensedGroupRows key={row.key} row={row} model={model} />
              ))}
            </Fragment>
          ))}
        </ErpListTable>
      )}
    </DaybookResults>
  );
}

function DaybookDateSummary({
  date,
  model,
  dayTotals,
  allDateGroups,
}: {
  date: string;
  model: FactoryDaybookModel;
  dayTotals: ReturnType<typeof currencyTotalsByDate>;
  allDateGroups: ReturnType<typeof groupsByDate>;
}) {
  const { showAmounts, formatDisplayDate } = model;
  return (
    <TableBody className={BODY_CLASS}>
      <TableRow className="bg-muted/30 font-semibold hover:bg-muted/50" data-testid={`row-date-${date}`}>
        <TableCell className="sticky start-0 z-10 bg-inherit ps-4 text-sm font-semibold">
          {formatDisplayDate(date + "T00:00:00")}
        </TableCell>
        <TableCell />
        <TableCell className="text-end font-mono font-semibold tabular-nums">
          {showAmounts && (
            <div className="space-y-0.5">
              {(dayTotals.get(date) ?? []).map(([currency, total]) => (
                <div key={currency} className="whitespace-nowrap">
                  {formatDaybookOriginal(total, currency)}
                  {currency !== "USD" && <span className="ms-1 text-xs text-muted-foreground">{currency}</span>}
                </div>
              ))}
              <ViewingEquivalent rows={allDateGroups.get(date) ?? []} projection={model.exportProjection} />
            </div>
          )}
        </TableCell>
      </TableRow>
    </TableBody>
  );
}
