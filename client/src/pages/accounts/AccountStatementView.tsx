import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { AccountTransactionRows } from "./AccountTransactionRows";
import { AccountStatementCards } from "./AccountStatementCards";
import { FxAgentEurStatement } from "./FxAgentEurStatement";
import { ErpMobileSummaryGrid } from "@/components/ui/erp-mobile-records";
import { drCrClass } from "@/lib/formatNumber";
import "./propertiesLedger.css";
import "./propertiesLedgerLightTheme.css";
import { OpeningBalanceAmount, openingBalanceLabel } from "./AccountStatementOpeningBalance";
import type { AccountStatementViewProps } from "./AccountStatementViewTypes";
import { useAccountStatementViewState } from "./useAccountStatementViewState";
import { AccountStatementViewSection } from "./AccountStatementViewSection";
import { AccountStatementViewAccountStatementPhoneHeader } from "./AccountStatementViewAccountStatementPhoneHeader";
import { AccountStatementFactorySupplierPanel } from "./AccountStatementFactorySupplierPanel";
import { AccountStatementFxCurrencyTabs } from "./AccountStatementFxCurrencyTabs";
import { AccountStatementDesktopKpis } from "./AccountStatementDesktopKpis";
import { PropertiesFreightHistoryPanel } from "./PropertiesFreightHistoryPanel";
import { CentralizedSupplierHistoryPanel } from "../suppliers/CentralizedSupplierHistoryPanel";

export function AccountStatementView(props: AccountStatementViewProps) {
  const {
    appMode,
    balSide,
    brokerStatementLoading,
    canChangeExistingRecords,
    canExportExcel,
    destinationFilter,
    destinationSelect,
    displayClosingBalance,
    exportExcel,
    factoryStatementLoading,
    filteredCount,
    formatAmount,
    formatDisplayDate,
    formatTransactionAmount,
    fxWalletId,
    handleOpenVoucher,
    hasFxTabs,
    hideBalances,
    isBrokerSupplier,
    isEurTab,
    isFactorySupplierAccount,
    isPhone,
    ledgerCompanyLabel,
    nativeWallet,
    onClose,
    openPdf,
    openWaRuleDialog,
    openingBalance,
    openingSide,
    pdfLang,
    periodFilter,
    phonePdfLanguage,
    printRef,
    selectedAccount,
    selectedVoucherIds,
    sendWaStatement,
    sendWaStatementMutation,
    setFxTabChoice,
    setPdfLang,
    setPeriodFilter,
    setShowBulkDeleteConfirm,
    setShowDeletedVouchers,
    showCustomerDestination,
    showDeletedVouchers,
    showNativeBalance,
    showWhatsApp,
    toggleSelectAll,
    toggleVoucherSelection,
    totalCredit,
    totalDebit,
    transactionCount,
    transactionError,
    transactionsLoading,
    vouchersWithBalance,
    waRule,
    columnHeaders,
  } = useAccountStatementViewState(props);

  if (isFactorySupplierAccount) {
    return (
      <AccountStatementFactorySupplierPanel
        selectedAccount={selectedAccount}
        onClose={onClose}
        isBrokerSupplier={isBrokerSupplier}
        factoryStatementLoading={factoryStatementLoading}
        brokerStatementLoading={brokerStatementLoading}
      />
    );
  }

  return (
    <div className="account-ledger-modern space-y-4">
      {isPhone ? (
        <AccountStatementViewAccountStatementPhoneHeader
          appMode={appMode}
          balSide={balSide}
          canChangeExistingRecords={canChangeExistingRecords}
          canExportExcel={canExportExcel}
          destinationSelect={destinationSelect}
          displayClosingBalance={displayClosingBalance}
          exportExcel={exportExcel}
          formatAmount={formatAmount}
          hideBalances={hideBalances}
          isEurTab={isEurTab}
          nativeWallet={nativeWallet}
          onClose={onClose}
          openPdf={openPdf}
          openWaRuleDialog={openWaRuleDialog}
          periodFilter={periodFilter}
          phonePdfLanguage={phonePdfLanguage}
          selectedAccount={selectedAccount}
          selectedVoucherIds={selectedVoucherIds}
          sendWaStatement={sendWaStatement}
          sendWaStatementMutation={sendWaStatementMutation}
          setPeriodFilter={setPeriodFilter}
          setShowBulkDeleteConfirm={setShowBulkDeleteConfirm}
          setShowDeletedVouchers={setShowDeletedVouchers}
          showDeletedVouchers={showDeletedVouchers}
          showNativeBalance={showNativeBalance}
          showWhatsApp={showWhatsApp}
          waRule={waRule}
        />
      ) : (
        <AccountStatementViewSection
          appMode={appMode}
          balSide={balSide}
          canChangeExistingRecords={canChangeExistingRecords}
          destinationSelect={destinationSelect}
          displayClosingBalance={displayClosingBalance}
          exportExcel={exportExcel}
          formatAmount={formatAmount}
          hideBalances={hideBalances}
          isEurTab={isEurTab}
          ledgerCompanyLabel={ledgerCompanyLabel}
          nativeWallet={nativeWallet}
          onClose={onClose}
          openPdf={openPdf}
          openWaRuleDialog={openWaRuleDialog}
          pdfLang={pdfLang}
          periodFilter={periodFilter}
          selectedAccount={selectedAccount}
          selectedVoucherIds={selectedVoucherIds}
          sendWaStatement={sendWaStatement}
          sendWaStatementMutation={sendWaStatementMutation}
          setPdfLang={setPdfLang}
          setPeriodFilter={setPeriodFilter}
          setShowBulkDeleteConfirm={setShowBulkDeleteConfirm}
          setShowDeletedVouchers={setShowDeletedVouchers}
          showDeletedVouchers={showDeletedVouchers}
          showNativeBalance={showNativeBalance}
          showWhatsApp={showWhatsApp}
          waRule={waRule}
        />
      )}

      {hasFxTabs && (
        <AccountStatementFxCurrencyTabs
          isEurTab={isEurTab}
          setFxTabChoice={setFxTabChoice}
          selectedAccount={selectedAccount}
        />
      )}

      {/* Error state */}
      {!isEurTab && transactionError && !transactionsLoading && (
        <ErrorState
          title="Failed to load this account period"
          description={transactionError}
          actionLabel="Retry"
          onAction={props.onRetryTransactions}
          actionPending={props.transactionsFetching}
        />
      )}

      {showCustomerDestination && destinationFilter !== "all" && (
        <p className="text-xs text-muted-foreground" data-testid="customer-destination-filter-status">
          Showing {filteredCount} of {vouchersWithBalance.length} transactions. Destination filter only changes visible
          rows; running and closing balances remain for the entire account.
        </p>
      )}

      {!isEurTab && (
        <div className="flex flex-wrap gap-1 md:hidden" data-testid="account-statement-mobile-column-filters">
          {columnHeaders.render("date", "mobile")}
          {columnHeaders.render("particulars", "mobile")}
          {columnHeaders.render("type", "mobile")}
        </div>
      )}

      {/* Stats row */}
      {!isEurTab && isPhone && !hideBalances && !transactionsLoading && !transactionError && (
        <ErpMobileSummaryGrid
          data-testid="account-statement-summary"
          items={[
            { label: "Transactions", value: transactionCount },
            {
              label: openingBalanceLabel(showNativeBalance),
              value: (
                <OpeningBalanceAmount openingBalance={openingBalance} side={openingSide} formatAmount={formatAmount} />
              ),
            },
            {
              label: showNativeBalance ? "Historical USD closing" : "Closing Balance",
              value: (
                <>
                  {formatAmount(Math.abs(displayClosingBalance))}
                  <span
                    className={`ms-1 text-[11px] font-normal opacity-70 ${drCrClass(balSide(displayClosingBalance))}`}
                  >
                    {balSide(displayClosingBalance)}
                  </span>
                </>
              ),
            },
            { label: showNativeBalance ? "Historic USD debit" : "Total Debit", value: formatAmount(totalDebit) },
            { label: showNativeBalance ? "Historic USD credit" : "Total Credit", value: formatAmount(totalCredit) },
          ]}
        />
      )}
      {!isEurTab && !isPhone && !hideBalances && !transactionsLoading && !transactionError && (
        <AccountStatementDesktopKpis
          transactionCount={transactionCount}
          showNativeBalance={showNativeBalance}
          openingBalance={openingBalance}
          openingSide={openingSide}
          formatAmount={formatAmount}
          totalDebit={totalDebit}
          totalCredit={totalCredit}
          balSide={balSide}
          displayClosingBalance={displayClosingBalance}
        />
      )}

      {selectedAccount.type.toLowerCase() === "supplier" && (
        <CentralizedSupplierHistoryPanel key={selectedAccount.accountId} supplierId={selectedAccount.accountId} hideBalances={hideBalances} />
      )}
      {selectedAccount.type.toLowerCase() === "ledger" && (
        <PropertiesFreightHistoryPanel key={selectedAccount.accountId} accountId={selectedAccount.accountId} hideBalances={hideBalances} />
      )}
      {/* Transactions are never blended across native EUR and historical USD. */}
      {isEurTab && fxWalletId ? (
        <FxAgentEurStatement walletId={fxWalletId} periodFilter={periodFilter} hideBalances={hideBalances} />
      ) : transactionsLoading ? (
        <LoadingState title="Loading account transactions…" />
      ) : transactionError ? null : (
        <>
          <div className="print:hidden">
            <AccountTransactionRows
              vouchersWithBalance={columnHeaders.filteredRows}
              summaryVouchersWithBalance={vouchersWithBalance}
              selectedVoucherIds={selectedVoucherIds}
              toggleSelectAll={toggleSelectAll}
              toggleVoucherSelection={toggleVoucherSelection}
              handleOpenVoucher={handleOpenVoucher}
              formatAmount={formatAmount}
              formatTransactionAmount={hasFxTabs ? undefined : formatTransactionAmount}
              hideBalances={hideBalances}
              appMode={appMode}
              openingBalance={openingBalance}
              closingBalance={displayClosingBalance}
              selectedAccount={selectedAccount}
              formatDisplayDate={formatDisplayDate}
              showCustomerDestination={showCustomerDestination}
              destinationFilter={destinationFilter}
              columnHeaders={columnHeaders}
            />
          </div>
          <div ref={printRef as React.RefObject<HTMLDivElement>} className="hidden print:block" aria-hidden="true">
            <AccountTransactionRows
              vouchersWithBalance={vouchersWithBalance}
              summaryVouchersWithBalance={vouchersWithBalance}
              selectedVoucherIds={selectedVoucherIds}
              toggleSelectAll={toggleSelectAll}
              toggleVoucherSelection={toggleVoucherSelection}
              handleOpenVoucher={handleOpenVoucher}
              formatAmount={formatAmount}
              formatTransactionAmount={hasFxTabs ? undefined : formatTransactionAmount}
              hideBalances={hideBalances}
              appMode={appMode}
              openingBalance={openingBalance}
              closingBalance={displayClosingBalance}
              selectedAccount={selectedAccount}
              formatDisplayDate={formatDisplayDate}
              showCustomerDestination={showCustomerDestination}
              destinationFilter="all"
              testIdPrefix="print-"
            />
          </div>
        </>
      )}
      {!isEurTab && !transactionsLoading && !transactionError && (
        <AccountStatementCards
          vouchersWithBalance={columnHeaders.filteredRows}
          summaryVouchersWithBalance={vouchersWithBalance}
          selectedVoucherIds={selectedVoucherIds}
          handleOpenVoucher={handleOpenVoucher}
          formatAmount={formatAmount}
          formatTransactionAmount={hasFxTabs ? undefined : formatTransactionAmount}
          hideBalances={hideBalances}
          openingBalance={openingBalance}
          closingBalance={displayClosingBalance}
          selectedAccount={selectedAccount}
          formatDisplayDate={formatDisplayDate}
          showCustomerDestination={showCustomerDestination}
          destinationFilter={destinationFilter}
        />
      )}
    </div>
  );
}
