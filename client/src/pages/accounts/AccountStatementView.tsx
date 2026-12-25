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
        periodFilter={model.periodFilter}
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
          openWaRuleDialog={model.openWaRuleDialog}
          periodFilter={model.periodFilter}
          phonePdfLanguage={model.phonePdfLanguage}
          selectedAccount={model.selectedAccount}
          selectedVoucherIds={model.selectedVoucherIds}
          sendWaStatement={model.sendWaStatement}
          sendWaStatementMutation={model.sendWaStatementMutation}
          setPeriodFilter={model.setPeriodFilter}
          onPeriodNavigate={model.onPeriodNavigate}
          setShowBulkDeleteConfirm={model.setShowBulkDeleteConfirm}
          setShowDeletedVouchers={model.setShowDeletedVouchers}
          showDeletedVouchers={model.showDeletedVouchers}
          showNativeBalance={model.showNativeBalance}
          showWhatsApp={model.showWhatsApp}
          waRule={model.waRule}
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
          openWaRuleDialog={model.openWaRuleDialog}
          pdfLang={model.pdfLang}
          periodFilter={model.periodFilter}
          selectedAccount={model.selectedAccount}
          selectedVoucherIds={model.selectedVoucherIds}
          sendWaStatement={model.sendWaStatement}
          sendWaStatementMutation={model.sendWaStatementMutation}
          setPdfLang={model.setPdfLang}
          setPeriodFilter={model.setPeriodFilter}
          onPeriodNavigate={model.onPeriodNavigate}
          setShowBulkDeleteConfirm={model.setShowBulkDeleteConfirm}
          setShowDeletedVouchers={model.setShowDeletedVouchers}
          showDeletedVouchers={model.showDeletedVouchers}
          showNativeBalance={model.showNativeBalance}
          showWhatsApp={model.showWhatsApp}
          waRule={model.waRule}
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
          actionLabel="Retry"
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
        transactionCount: model.transactionCount,
        showNativeBalance: model.showNativeBalance,
        openingBalance: model.openingBalance,
        openingSide: model.openingSide,
        formatAmount: model.formatAmount,
        displayClosingBalance: model.displayClosingBalance,
        balSide: model.balSide,
        totalDebit: model.totalDebit,
        totalCredit: model.totalCredit,
      }}
    />
  ) : (
    <AccountStatementDesktopKpis
      transactionCount={model.transactionCount}
      showNativeBalance={model.showNativeBalance}
      openingBalance={model.openingBalance}
      openingSide={model.openingSide}
      formatAmount={model.formatAmount}
      totalDebit={model.totalDebit}
      totalCredit={model.totalCredit}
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
