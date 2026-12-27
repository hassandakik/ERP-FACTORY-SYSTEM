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
import { ChevronDown, ChevronRight } from "lucide-react";
import { DaybookResults, DaybookTableState } from "@/components/daybook/DaybookFrame";
import { DirectoryChunks } from "@/components/DirectoryChunks";
import { PaginationBar } from "@/components/PaginationBar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core";
import { useClientTablePagination } from "@/hooks/use-client-table-pagination";
import { formatDaybookOriginal } from "./daybookViewMoney";
import { formatTxType, getFactoryTxTypeBadge } from "./daybookUtils";
import { FactoryDaybookEntryRow } from "./FactoryDaybookEntryRow";
import type { CondensedRow, FactoryDaybookModel } from "./useFactoryDaybookModel";
import { ViewingEquivalent, BaleSummaryRow } from "./BaleSummaryRow";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog, factoryBooksText } from "@/i18n/catalog/factory-books";

/** Groups shown per page; one group is one transaction type on one day. */
const GROUPS_PER_PAGE = 100;
// Groups render as several table bodies; each carries the table body styling.
const BODY_CLASS = "text-foreground dark:[&_td]:border-border/70 dark:[&_tr]:border-border/70";

function CondensedGroupRows({ row, model }: { row: CondensedRow; model: FactoryDaybookModel }) {
  const { tNode } = useModuleTranslation(factoryBooksCatalog);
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
              <span className="sr-only"> {tNode("factory-books.on", { date: row.date })}</span>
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
  const { t } = useModuleTranslation(factoryBooksCatalog);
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
  const renderDaybookTableState = () => (
    <DaybookTableState
      isLoading={isLoading}
      errorMessage={
        isError ? (error instanceof Error ? error.message : t("factory-books.theFactoryDaybookCould")) : null
      }
      onRetry={() => void refetch()}
      isEmpty={filteredEntries.length === 0}
      emptyTitle={
        hasActiveFilters ? t("factory-books.noTransactionsFoundMatching") : t("factory-books.noTransactionsFound")
      }
      emptyDescription={hasActiveFilters ? undefined : t("factory-books.factoryTransactionsWillAppear")}
      emptyAction={
        hasActiveFilters ? (
          <Button variant="outline" onClick={model.clearFilters} data-testid="button-clear-filters-empty">
            {t("factory-books.clearFilters")}
          </Button>
        ) : undefined
      }
    />
  );
  return (
    <DaybookResults
      description={t("factory-books.allFactoryTransactionsIn")}
      count={
        filteredEntries.length > 0
          ? factoryBooksText("factory-books.groupCount", { count: condensedRows.length })
          : undefined
      }
      footer={!showState && <GroupsSection pagination={pagination} condensedRows={condensedRows} />}
    >
      {showState ? (
        renderDaybookTableState()
      ) : (
        <ErpListTable
          pageKey="factory-daybook-condensed"
          className="text-foreground dark:[&_td]:border-border/70 dark:[&_tr]:border-border/70"
          scrollLabel={t("factory-books.condensedFactoryDaybook")}
          // Phones restack rows as cards; the Factory phone regression forbids sideways table scroll.
          mobileLayout="cards"
          wrapperClassName="max-h-(--workspace-table-max-height)"
        >
          <TableHeader className="sticky top-0 z-20 bg-muted [&_th]:bg-muted [&_th]:text-foreground/90">
            <TableRow>
              <TableHead className="sticky start-0 z-10 bg-muted ps-4">
                <span className="inline-flex items-center gap-1">
                  {model.columnHeaders?.render("date", "desktop") ?? t("factory-books.date")} /{" "}
                  {model.columnHeaders?.render("type", "desktop") ?? t("factory-books.type")}
                </span>
              </TableHead>
              <TableHead className="text-end">{t("factory-books.count")}</TableHead>
              <TableHead className="text-end">
                {showAmounts ? t("factory-books.total") : <span className="sr-only">{t("factory-books.actions")}</span>}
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

function GroupsSection({
  pagination,
  condensedRows,
}: {
  pagination: ReturnType<typeof useClientTablePagination>;
  condensedRows: CondensedRow[];
}) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  return (
    <PaginationBar
      page={pagination.page}
      totalPages={pagination.totalPages}
      total={condensedRows.length}
      pageSize={pagination.pageSize}
      onPageChange={pagination.setPage}
      noun={t("factory-books.groups")}
    />
  );
}
