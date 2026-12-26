import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { type AccountTransactionRowsProps } from "./AccountTransactionRowsModel";
import { useAccountTransactionRowsState } from "./useAccountTransactionRowsState";
import { AccountTransactionRowsTableBody } from "./AccountTransactionRowsTableBody";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";
export type { AccountStatementRow, AccountTransactionRowsProps } from "./AccountTransactionRowsModel";

export function AccountTransactionRows({
  vouchersWithBalance,
  summaryVouchersWithBalance,
  selectedVoucherIds,
  toggleSelectAll,
  toggleVoucherSelection,
  handleOpenVoucher,
  formatAmount: fmt,
  formatTransactionAmount,
  hideBalances,
  appMode,
  openingBalance,
  closingBalance,
  formatDisplayDate,
  showCustomerDestination = false,
  destinationFilter = "all",
  columnHeaders,
  testIdPrefix = "",
}: AccountTransactionRowsProps) {
  const {
    showDestination,
    colSpanMid,
    totalColumns,
    totalDebit,
    totalCredit,
    isReferenceRow,
    allSelectableSelected,
    virtualRows,
    renderedVouchers,
    handleSelectAllRows,
    balSide,
  } = useAccountTransactionRowsState({
    vouchersWithBalance,
    summaryVouchersWithBalance,
    selectedVoucherIds,
    toggleSelectAll,
    toggleVoucherSelection,
    hideBalances,
    appMode,
    showCustomerDestination,
    destinationFilter,
  });

  return (
    <div
      ref={virtualRows.scrollRef}
      className="rounded-xl border overflow-auto max-h-(--workspace-table-max-height) table-responsive print:border-0 print:max-h-none print:overflow-visible hidden md:block print:block!"
      data-testid="account-statement-scroll-region"
    >
      <Table wrapperClassName="overflow-visible border-0 rounded-none max-h-none">
        <AccountStatementTableHeader
          allSelectableSelected={allSelectableSelected}
          handleSelectAllRows={handleSelectAllRows}
          testIdPrefix={testIdPrefix}
          columnHeaders={columnHeaders}
          appMode={appMode}
          showDestination={showDestination}
          hideBalances={hideBalances}
        />
        <AccountTransactionRowsTableBody
          appMode={appMode}
          balSide={balSide}
          closingBalance={closingBalance}
          colSpanMid={colSpanMid}
          destinationFilter={destinationFilter}
          formatAmount={fmt}
          formatDisplayDate={formatDisplayDate}
          formatTransactionAmount={formatTransactionAmount}
          handleOpenVoucher={handleOpenVoucher}
          hideBalances={hideBalances}
          isReferenceRow={isReferenceRow}
          openingBalance={openingBalance}
          renderedVouchers={renderedVouchers}
          selectedVoucherIds={selectedVoucherIds}
          showDestination={showDestination}
          toggleVoucherSelection={toggleVoucherSelection}
          totalColumns={totalColumns}
          totalCredit={totalCredit}
          totalDebit={totalDebit}
          virtualRows={virtualRows}
          testIdPrefix={testIdPrefix}
        />
      </Table>
    </div>
  );
}

function AccountStatementTableHeader({
  allSelectableSelected,
  handleSelectAllRows,
  testIdPrefix,
  columnHeaders,
  appMode,
  showDestination,
  hideBalances,
}: Pick<AccountTransactionRowsProps, "columnHeaders" | "appMode" | "hideBalances"> &
  Pick<
    ReturnType<typeof useAccountTransactionRowsState>,
    "allSelectableSelected" | "handleSelectAllRows" | "showDestination"
  > & { testIdPrefix: string }) {
  const { t } = useModuleTranslation(accountsCatalog);
  return (
    <TableHeader className="sticky top-0 z-30 bg-background">
      <TableRow className="bg-muted/40 hover:bg-muted/40">
        <TableHead className="w-[40px] py-3 print:hidden">
          <Checkbox
            checked={allSelectableSelected}
            onCheckedChange={handleSelectAllRows}
            aria-label={t("accounts.selectAll")}
            data-testid={`${testIdPrefix}checkbox-select-all`}
          />
        </TableHead>
        <TableHead className="col-date w-[100px] py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {columnHeaders?.render("date", "desktop") ?? t("accounts.date")}
        </TableHead>
        <TableHead className="col-particulars py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {columnHeaders?.render("particulars", "desktop") ?? t("accounts.particulars")}{" "}
          {columnHeaders?.render("type", "desktop")}
        </TableHead>
        {appMode === "factory" && (
          <TableHead className="py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("accounts.notes")}
          </TableHead>
        )}
        {showDestination && (
          <TableHead
            className="w-[150px] py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
            data-testid="column-customer-destination"
          >
            {t("accounts.destination")}
          </TableHead>
        )}
        {!hideBalances && (
          <TableHead className="col-amount text-end w-[120px] py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("accounts.debit")}
          </TableHead>
        )}
        {!hideBalances && (
          <TableHead className="col-amount text-end w-[120px] py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("accounts.credit")}
          </TableHead>
        )}
        {!hideBalances && (
          <TableHead className="col-balance text-end w-[130px] py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("accounts.balance")}
          </TableHead>
        )}
      </TableRow>
    </TableHeader>
  );
}
