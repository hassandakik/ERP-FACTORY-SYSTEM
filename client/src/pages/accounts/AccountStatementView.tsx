import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { AccountTransactionRows } from "./AccountTransactionRows";
import { AccountStatementCards } from "./AccountStatementCards";
import { FxAgentEurStatement } from "./FxAgentEurStatement";
import "./propertiesLedger.css";
import "./propertiesLedgerLightTheme.css";
import type { AccountStatementViewProps } from "./AccountStatementViewTypes";
import { useAccountStatementViewState } from "./useAccountStatementViewState";
import { AccountStatementViewSection } from "./AccountStatementViewSection";
import { AccountStatementViewAccountStatementPhoneHeader } from "./AccountStatementViewAccountStatementPhoneHeader";
import { AccountStatementFactorySupplierPanel } from "./AccountStatementFactorySupplierPanel";
import { AccountStatementFxCurrencyTabs } from "./AccountStatementFxCurrencyTabs";
import { AccountStatementDesktopKpis } from "./AccountStatementDesktopKpis";
import { PropertiesFreightHistoryPanel } from "./PropertiesFreightHistoryPanel";
import { CentralizedSupplierHistoryPanel } from "../suppliers/CentralizedSupplierHistoryPanel";
import { MobileStatementSummary } from "./MobileStatementSummary";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

export function AccountStatementView(props: AccountStatementViewProps) {
  const { t, tNode } = useModuleTranslation(accountsCatalog);
  const model = useAccountStatementViewState(props);

  if (model.isFactorySupplierAccount) {
    return (
      <AccountStatementFactorySupplierPanel
        selectedAccount={model.selectedAccount}
        onClose={model.onClose}
        isBrokerSupplier={model.isBrokerSupplier}
        factoryStatementLoading={model.factoryStatementLoading}
        brokerStatementLoading={model.brokerStatementLoading}
      />
    );
  }

  const renderAccountTransactionRows = () =>
    model.isEurTab && model.fxWalletId ? (
      <FxAgentEurStatement
        walletId={model.fxWalletId}
        periodFilter={model.period.periodFilter}
        hideBalances={model.hideBalances}
      />
    ) : model.transactionsLoading ? (
      <LoadingState title={t("accounts.loadingAccount")} />
    ) : model.transactionError ? null : (
      <>
        <div className="print:hidden">
          <AccountTransactionRows
            vouchersWithBalance={model.columnHeaders.filteredRows}
            summaryVouchersWithBalance={model.vouchersWithBalance}
            selectedVoucherIds={model.selectedVoucherIds}
            toggleSelectAll={model.toggleSelectAll}
            toggleVoucherSelection={model.toggleVoucherSelection}
            handleOpenVoucher={model.handleOpenVoucher}
            formatAmount={model.formatAmount}
            formatTransactionAmount={model.hasFxTabs ? undefined : model.formatTransactionAmount}
            hideBalances={model.hideBalances}
            appMode={model.appMode}
            openingBalance={model.openingBalance}
            closingBalance={model.displayClosingBalance}
            formatDisplayDate={model.formatDisplayDate}
            showCustomerDestination={model.showCustomerDestination}
            destinationFilter={model.destinationFilter}
            columnHeaders={model.columnHeaders}
          />
        </div>
        <div ref={model.printRef as React.RefObject<HTMLDivElement>} className="hidden print:block" aria-hidden="true">
          <AccountTransactionRows
            vouchersWithBalance={model.vouchersWithBalance}
            summaryVouchersWithBalance={model.vouchersWithBalance}
            selectedVoucherIds={model.selectedVoucherIds}
            toggleSelectAll={model.toggleSelectAll}
            toggleVoucherSelection={model.toggleVoucherSelection}
            handleOpenVoucher={model.handleOpenVoucher}
            formatAmount={model.formatAmount}
            formatTransactionAmount={model.hasFxTabs ? undefined : model.formatTransactionAmount}
            hideBalances={model.hideBalances}
            appMode={model.appMode}
            openingBalance={model.openingBalance}
            closingBalance={model.displayClosingBalance}
            formatDisplayDate={model.formatDisplayDate}
            showCustomerDestination={model.showCustomerDestination}
            destinationFilter="all"
            testIdPrefix="print-"
          />
        </div>
      </>
    );
  return (
    <div className="account-ledger-modern space-y-4">
      {model.isPhone ? (
        <AccountStatementViewAccountStatementPhoneHeader
          appMode={model.appMode}
          balSide={model.balSide}
          canChangeExistingRecords={model.canChangeExistingRecords}
          canExportExcel={model.canExportExcel}
          destinationSelect={model.destinationSelect}
          displayClosingBalance={model.displayClosingBalance}
          exportExcel={model.exportExcel}
          formatAmount={model.formatAmount}
          hideBalances={model.hideBalances}
          isEurTab={model.isEurTab}
          nativeWallet={model.nativeWallet}
          onClose={model.onClose}
          openPdf={model.openPdf}
          phonePdfLanguage={model.phonePdfLanguage}
          period={model.period}
          selectedAccount={model.selectedAccount}
          selectedVoucherIds={model.selectedVoucherIds}
          setShowBulkDeleteConfirm={model.setShowBulkDeleteConfirm}
          setShowDeletedVouchers={model.setShowDeletedVouchers}
          showDeletedVouchers={model.showDeletedVouchers}
          showNativeBalance={model.showNativeBalance}
          whatsApp={model.whatsApp}
        />
      ) : (
        <AccountStatementViewSection
          appMode={model.appMode}
          balSide={model.balSide}
          canChangeExistingRecords={model.canChangeExistingRecords}
          destinationSelect={model.destinationSelect}
          displayClosingBalance={model.displayClosingBalance}
          exportExcel={model.exportExcel}
          formatAmount={model.formatAmount}
          hideBalances={model.hideBalances}
          isEurTab={model.isEurTab}
          ledgerCompanyLabel={model.ledgerCompanyLabel}
          nativeWallet={model.nativeWallet}
          onClose={model.onClose}
          openPdf={model.openPdf}
          pdfLang={model.pdfLang}
          period={model.period}
          selectedAccount={model.selectedAccount}
          selectedVoucherIds={model.selectedVoucherIds}
          setPdfLang={model.setPdfLang}
          setShowBulkDeleteConfirm={model.setShowBulkDeleteConfirm}
          setShowDeletedVouchers={model.setShowDeletedVouchers}
          showDeletedVouchers={model.showDeletedVouchers}
          showNativeBalance={model.showNativeBalance}
          whatsApp={model.whatsApp}
        />
      )}

      {model.hasFxTabs && (
        <AccountStatementFxCurrencyTabs
          isEurTab={model.isEurTab}
          setFxTabChoice={model.setFxTabChoice}
          selectedAccount={model.selectedAccount}
        />
      )}

      {/* Error state */}
      {!model.isEurTab && model.transactionError && !model.transactionsLoading && (
        <ErrorState
          title={t("accounts.failedLoadAccount")}
          description={model.transactionError}
          actionLabel={t("accounts.retry")}
          onAction={props.onRetryTransactions}
          actionPending={props.transactionsFetching}
        />
      )}

      {model.showCustomerDestination && model.destinationFilter !== "all" && (
        <p className="text-xs text-muted-foreground" data-testid="customer-destination-filter-status">
          {tNode("accounts.showingTransactions", {
            filteredCount: model.filteredCount,
            count: model.vouchersWithBalance.length,
          })}
        </p>
      )}

      {!model.isEurTab && <StatementMobileColumnFiltersSection model={model} />}

      {/* Stats row */}
      <StatementTotals model={model} />
      {model.selectedAccount.type.toLowerCase() === "supplier" && (
        <CentralizedSupplierHistoryPanel
          key={model.selectedAccount.accountId}
          supplierId={model.selectedAccount.accountId}
          hideBalances={model.hideBalances}
        />
      )}
      {model.selectedAccount.type.toLowerCase() === "ledger" && (
        <PropertiesFreightHistoryPanel
          key={model.selectedAccount.accountId}
          accountId={model.selectedAccount.accountId}
          hideBalances={model.hideBalances}
        />
      )}
      {/* Transactions are never blended across native EUR and historical USD. */}
      {renderAccountTransactionRows()}
      <StatementCards model={model} />
    </div>
  );
}

function StatementMobileColumnFiltersSection({ model }: { model: ReturnType<typeof useAccountStatementViewState> }) {
  return (
    <div className="flex flex-wrap gap-1 md:hidden" data-testid="account-statement-mobile-column-filters">
      {model.columnHeaders.render("date", "mobile")}
      {model.columnHeaders.render("particulars", "mobile")}
      {model.columnHeaders.render("type", "mobile")}
    </div>
  );
}

type StatementProps = { model: ReturnType<typeof useAccountStatementViewState> };

function StatementTotals({ model }: StatementProps) {
  if (model.isEurTab || model.hideBalances || model.transactionsLoading || model.transactionError) return null;
  return model.isPhone ? (
    <MobileStatementSummary
      {...{
        transactionCount: model.totals.transactionCount,
        showNativeBalance: model.showNativeBalance,
        openingBalance: model.openingBalance,
        openingSide: model.totals.openingSide,
        formatAmount: model.formatAmount,
        displayClosingBalance: model.displayClosingBalance,
        balSide: model.balSide,
        totalDebit: model.totals.totalDebit,
        totalCredit: model.totals.totalCredit,
      }}
    />
  ) : (
    <AccountStatementDesktopKpis
      transactionCount={model.totals.transactionCount}
      showNativeBalance={model.showNativeBalance}
      openingBalance={model.openingBalance}
      openingSide={model.totals.openingSide}
      formatAmount={model.formatAmount}
      totalDebit={model.totals.totalDebit}
      totalCredit={model.totals.totalCredit}
      balSide={model.balSide}
      displayClosingBalance={model.displayClosingBalance}
    />
  );
}

function StatementCards({ model }: StatementProps) {
  if (model.isEurTab || model.transactionsLoading || model.transactionError) return null;
  return (
    <AccountStatementCards
      vouchersWithBalance={model.columnHeaders.filteredRows}
      summaryVouchersWithBalance={model.vouchersWithBalance}
      selectedVoucherIds={model.selectedVoucherIds}
      handleOpenVoucher={model.handleOpenVoucher}
      formatAmount={model.formatAmount}
      formatTransactionAmount={model.hasFxTabs ? undefined : model.formatTransactionAmount}
      hideBalances={model.hideBalances}
      openingBalance={model.openingBalance}
      closingBalance={model.displayClosingBalance}
      formatDisplayDate={model.formatDisplayDate}
      showCustomerDestination={model.showCustomerDestination}
      destinationFilter={model.destinationFilter}
    />
  );
}
