import { formatCount, formatDate } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { stockVoucherExportColumns, stockVoucherExportFooter } from "@/pages/stock-ledger/stockVoucherExportColumns";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { useStockItemVouchersState } from "./useStockItemVouchersState";
import { useCompany } from "@/contexts/CompanyContext";
import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import {
  displayedOutwardRate,
  displayedOutwardValue,
  stockItemVoucherColumns,
} from "@/pages/stock-item-history/stockItemHistoryColumnHeaders";
import { FilteredNote, MobileFilters, NoMatches } from "@/pages/stock-ledger/columnFilterParts";
import type { Transaction } from "./StockItemVouchersTypes";
import { renderTableRow, renderTableHeader } from "./stockItemVoucherRows";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";
import { type Currency } from "@/contexts/CurrencyContextValueProvider";

type IndexedTransaction = Transaction & { index: number };

export default function StockItemVouchers() {
  const { t, tNode } = useModuleTranslation(stockItemsCatalog);
  const {
    formatAmount,
    stockItemId,
    navigate,
    periodFilter,
    setPeriodFilter,
    isLoading,
    isError,
    data,
    refetch,
    getTransactionEditUrl,
    handleParticularsClick,
    year,
    month,
  } = useStockItemVouchersState();
  const { selectedCompany } = useCompany();
  // The Opening Balance row is pinned above the rules; each row keeps its server running balance.
  const indexed: IndexedTransaction[] = (data?.transactions ?? []).map((txn, index) => ({ ...txn, index }));
  const opening = indexed.filter((txn) => txn.isOpeningBalance);
  const movements = indexed.filter((txn) => !txn.isOpeningBalance);
  const rules = useLoadedTableColumnMenus(
    movements,
    stockItemVoucherColumns,
    JSON.stringify([
      selectedCompany?.id,
      selectedCompany?.role,
      stockItemId,
      year,
      month,
      periodFilter.fromDate,
      periodFilter.toDate,
    ]),
    "stock-history-vouchers"
  );
  const rows = [...opening, ...rules.filteredRows];
  const desktopHeader = (label: string, field: (typeof stockItemVoucherColumns.fields)[number]) => (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      {label}
      {rules.render(field, "desktop", true)}
    </span>
  );

  if (isLoading) {
    return (
      <div className="w-full min-w-0 max-w-full space-y-6 p-0 sm:p-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-[400px] w-full" />
      </div>
    );
  }

  if (isError && !data) {
    return (
      <div className="w-full min-w-0 max-w-full p-0 sm:p-6">
        <ErrorState onAction={() => void refetch()} actionLabel={t("stock-items.tryAgain")} />
      </div>
    );
  }

  const getExportRows = () =>
    data && data.transactions.length > 0 ? stockVoucherExportFooter(data.totals) : undefined;
  const renderTableBody = () => (
    <TableBody>
      {rules.active && rules.filteredRows.length === 0 && <NoMatches colSpan={12} />}
      {rows.map(({ index: idx, ...txn }) => (
        <TableRow
          key={idx}
          data-testid={`row-txn-${idx}`}
          className={txn.isOpeningBalance ? "bg-muted/30 font-medium" : ""}
        >
          <TableCell className="border-e tabular-nums">{txn.isOpeningBalance ? "" : formatDate(txn.date)}</TableCell>
          <TableCell className={`border-e ${txn.isOpeningBalance ? "font-semibold" : ""}`}>
            {getTransactionEditUrl(txn) ? (
              <button
                onClick={() => handleParticularsClick(txn)}
                className="text-start text-primary hover:underline cursor-pointer"
                data-testid={`link-particulars-${idx}`}
              >
                {txn.particulars}
              </button>
            ) : (
              txn.particulars
            )}
          </TableCell>
          <TableCell className="border-e text-xs">{txn.vchType}</TableCell>
          <TableCell className="text-end tabular-nums">{formatCount(txn.inwardQty, { zero: "" })}</TableCell>
          <TableCell className="text-end tabular-nums">{formatAmount(txn.inwardRate)}</TableCell>
          <TableCell className="text-end tabular-nums border-e">{formatAmount(txn.inwardValue)}</TableCell>
          <TableCell className="text-end tabular-nums">{formatCount(txn.outwardQty, { zero: "" })}</TableCell>
          <TableCell className="text-end tabular-nums">{formatAmount(displayedOutwardRate(txn))}</TableCell>
          <TableCell className="text-end tabular-nums border-e">{formatAmount(displayedOutwardValue(txn))}</TableCell>
          <TableCell className="text-end tabular-nums font-medium">
            {formatCount(txn.closingQty, { zero: "" })}
          </TableCell>
          <TableCell className="text-end tabular-nums">{formatAmount(txn.closingRate)}</TableCell>
          <TableCell className="text-end tabular-nums font-medium">{formatAmount(txn.closingValue)}</TableCell>
        </TableRow>
      ))}

      {data?.transactions.length === 0 && (
        <TableRow>
          <TableCell colSpan={12} className="text-center text-muted-foreground py-8">
            {t("stock-items.noTransactionsFoundFor")}
          </TableCell>
        </TableRow>
      )}

      {data && data.transactions.length > 0 && renderTableRow(data, formatAmount)}
    </TableBody>
  );
  return (
    <div className="w-full min-w-0 max-w-full space-y-4 p-0 sm:space-y-6 sm:p-6">
      <PageHeader
        title={t("stock-items.stockItemVouchers")}
        onBack={() => navigate(`/stock-items/${stockItemId}/history`)}
        meta={
          data?.stockItem && (
            <span data-testid="text-item-name">
              {data.stockItem.name} ({data.stockItem.code}) - {data.monthName} {data.year}
            </span>
          )
        }
      >
        <ReportPeriodFilter
          jumpMode="day"
          initialUnit="month"
          value={periodFilter}
          onChange={setPeriodFilter}
          data-testid="period-filter"
        />
        <RowsExportMenu
          title={t("stock-items.vouchers", { name: data?.stockItem.name ?? t("stock-items.stockItem") })}
          sheetName={t("stock-items.stockItemVouchers")}
          rows={data?.transactions ?? []}
          columns={stockVoucherExportColumns(formatDate)}
          footer={getExportRows()}
          resource="erp.stock_items"
          period={{ from: periodFilter.fromDate, to: periodFilter.toDate }}
        />
      </PageHeader>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-lg">
            {tNode("stock-items.transactionsFor", { monthName: data?.monthName, year: data?.year })}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <MobileFilters testId="stock-history-vouchers-mobile-filters" className="md:hidden phone-land:flex">
            {stockItemVoucherColumns.fields.map((field) => (
              <span key={field}>{rules.render(field, "mobile")}</span>
            ))}
          </MobileFilters>
          {rules.active && (
            <FilteredNote
              shown={rules.filteredRows.length}
              total={movements.length}
              clear={rules.clear}
              testId="stock-history-vouchers-filtered"
            />
          )}
          <div className="hidden md:block phone-land:hidden overflow-x-auto">
            <Table mobileLayout="cards" data-mobile-card-density="compact" className="text-sm">
              {renderTableHeader(desktopHeader)}
              {renderTableBody()}
            </Table>
          </div>

          <div className="md:hidden phone-land:block space-y-2">
            {data?.transactions.length === 0 && (
              <EmptyState title={t("stock-items.noTransactionsFoundFor")} className="py-8" />
            )}
            {rules.active && rules.filteredRows.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">{t("stock-items.noRowsMatchThe")}</p>
            )}
            {rows.map(({ index: idx, ...txn }) => (
              <div
                key={idx}
                className={`p-3 rounded-md border text-sm ${txn.isOpeningBalance ? "bg-muted/30" : ""}`}
                data-testid={`row-txn-${idx}`}
              >
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex-1 min-w-0">
                    {getTransactionEditUrl(txn) ? (
                      <button
                        onClick={() => handleParticularsClick(txn)}
                        className="text-start text-primary hover:underline cursor-pointer font-medium truncate block w-full"
                        data-testid={`link-particulars-${idx}`}
                      >
                        {txn.particulars}
                      </button>
                    ) : (
                      <span className={`block truncate ${txn.isOpeningBalance ? "font-semibold" : "font-medium"}`}>
                        {txn.particulars}
                      </span>
                    )}
                    <div className="flex items-center gap-2 mt-0.5 text-xs text-muted-foreground">
                      {!txn.isOpeningBalance && <span>{formatDate(txn.date)}</span>}
                      <span>{txn.vchType}</span>
                    </div>
                  </div>
                </div>
                <MovementQuantities txn={txn} formatAmount={formatAmount} />
              </div>
            ))}

            {data && data.transactions.length > 0 && (
              <div className="p-3 rounded-md border bg-muted/50 text-sm font-bold">
                <div className="mb-2">{t("stock-items.totals")}</div>
                <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere gap-2 text-xs">
                  <div>
                    <div className="text-muted-foreground font-normal">{t("stock-items.inward")}</div>
                    <div className="font-mono">{formatCount(data.totals.inwardQty, { zero: "" })}</div>
                    <div className="font-mono text-muted-foreground font-normal">
                      {formatAmount(data.totals.inwardValue)}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground font-normal">{t("stock-items.outward")}</div>
                    <div className="font-mono">{formatCount(data.totals.outwardQty, { zero: "" })}</div>
                    <div className="font-mono text-muted-foreground font-normal">
                      {formatAmount(data.totals.outwardValue)}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground font-normal">{t("stock-items.closing")}</div>
                    <div className="font-mono">{formatCount(data.totals.closingQty, { zero: "" })}</div>
                    <div className="font-mono text-muted-foreground font-normal">
                      {formatAmount(data.totals.closingValue)}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function MovementQuantities({
  txn,
  formatAmount,
}: {
  txn: Transaction;
  formatAmount: (amount: number | string | null | undefined, currency?: Currency) => string;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere gap-2 text-xs">
      {(txn.inwardQty > 0 || txn.isOpeningBalance) && (
        <div>
          <div className="text-muted-foreground">{t("stock-items.in")}</div>
          <div className="font-mono">
            {formatCount(txn.inwardQty, { zero: "" })} @ {formatAmount(txn.inwardRate)}
          </div>
        </div>
      )}
      {txn.outwardQty > 0 && (
        <div>
          <div className="text-muted-foreground">{t("stock-items.out")}</div>
          <div className="font-mono">
            {formatCount(txn.outwardQty, { zero: "" })} @ {formatAmount(displayedOutwardRate(txn))}
          </div>
        </div>
      )}
      <div>
        <div className="text-muted-foreground">{t("stock-items.closing")}</div>
        <div className="font-mono font-medium">{formatCount(txn.closingQty, { zero: "" })}</div>
        <div className="font-mono text-muted-foreground">{formatAmount(txn.closingValue)}</div>
      </div>
    </div>
  );
}
