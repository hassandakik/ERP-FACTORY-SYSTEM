import { formatDate } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { stockVoucherExportColumns, stockVoucherExportFooter } from "@/pages/stock-ledger/stockVoucherExportColumns";
import { DataTable } from "@/components/ui/data-table";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { useStockItemVouchersState } from "./useStockItemVouchersState";
import { useCompany } from "@/contexts/CompanyContext";
import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { stockItemVoucherColumns } from "@/pages/stock-item-history/stockItemHistoryColumnHeaders";
import { FilteredNote, FilterNoMatchesMessage, MobileFilters } from "@/pages/stock-ledger/columnFilterParts";
import type { Transaction } from "./StockItemVouchersTypes";
import { TotalsCard, TransactionCard } from "./StockItemVoucherCards";
import { MovementHeadings, stockItemVoucherTableColumns } from "./stockItemVoucherTableColumns";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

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
  const transactions = data?.transactions ?? [];
  const indexed: IndexedTransaction[] = transactions.map((txn, index) => ({ ...txn, index }));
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
  const noMatches = rules.active && rules.filteredRows.length === 0;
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

  const totals = transactions.length > 0 ? data?.totals : undefined;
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
          rows={transactions}
          columns={stockVoucherExportColumns(formatDate)}
          footer={totals && stockVoucherExportFooter(totals)}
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
            <VoucherTable
              rows={rows}
              noMatches={noMatches}
              columns={stockItemVoucherTableColumns({
                formatAmount,
                getTransactionEditUrl,
                handleParticularsClick,
                renderMenu: (field) => rules.render(field, "desktop", true),
                totals,
              })}
            />
          </div>

          <div className="md:hidden phone-land:block space-y-2">
            {data?.transactions.length === 0 && (
              <EmptyState title={t("stock-items.noTransactionsFoundFor")} className="py-8" />
            )}
            {noMatches && (
              <p className="py-6 text-center text-sm text-muted-foreground">{t("stock-items.noRowsMatchThe")}</p>
            )}
            {rows.map(({ index, ...txn }) => (
              <TransactionCard
                key={index}
                index={index}
                txn={txn}
                formatAmount={formatAmount}
                getTransactionEditUrl={getTransactionEditUrl}
                handleParticularsClick={handleParticularsClick}
              />
            ))}

            {totals && <TotalsCard totals={totals} formatAmount={formatAmount} />}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function VoucherTable({
  rows,
  columns,
  noMatches,
}: {
  rows: IndexedTransaction[];
  columns: ReturnType<typeof stockItemVoucherTableColumns>;
  noMatches: boolean;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <DataTable
      mobileLayout="scroll"
      className="text-sm"
      headerRows={<MovementHeadings />}
      columns={columns}
      rows={rows}
      rowKey={(txn) => txn.index}
      rowProps={(txn) => ({
        "data-testid": `row-txn-${txn.index}`,
        className: txn.isOpeningBalance ? "bg-muted/30 font-medium" : "",
      })}
      // Only the opening balance is left: say so under it.
      renderRowDetail={(txn) => {
        if (txn.isOpeningBalance && noMatches)
          return (
            <p className="py-6 text-center text-sm text-muted-foreground">
              <FilterNoMatchesMessage />
            </p>
          );
        return null;
      }}
      emptyMessage={noMatches ? <FilterNoMatchesMessage /> : t("stock-items.noTransactionsFoundFor")}
      footerWhenEmpty
    />
  );
}
