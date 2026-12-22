// Extracted from ./AccountsLegacy.tsx
import { SearchField } from "@/components/ui/search-field";
import { FileSearch, Layers } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { AccountTable } from "./AccountTable";
import { AccountStatementView } from "./AccountStatementView";
import { ZambiaCashCurrencyTransfer } from "./ZambiaCashCurrencyTransfer";
import { AccountSearchResults } from "../accountslegacy/AccountSearchResults";
import { FindVoucherTab } from "../accountslegacy/FindVoucherTab";
import { useAccountsState } from "./useAccountsState";

export function AccountsTabs({
  accountOrder,
  activeAccountTab,
  canChangeExistingRecords,
  closeSelectedAccount,
  displayLayout,
  model,
  phoneStatementOpen,
  presentedSearchModel,
  presentedSelectedAccount,
  presentedStatement,
  selectedAccount,
  selectedAccountIsLedger,
  setRequestedAccountTab,
  showFindVoucher,
  showViewAccounts,
  visibleFilteredAccounts,
}: Pick<
  ReturnType<typeof useAccountsState>,
  | "accountOrder"
  | "activeAccountTab"
  | "canChangeExistingRecords"
  | "closeSelectedAccount"
  | "displayLayout"
  | "model"
  | "phoneStatementOpen"
  | "presentedSearchModel"
  | "presentedSelectedAccount"
  | "presentedStatement"
  | "selectedAccount"
  | "selectedAccountIsLedger"
  | "setRequestedAccountTab"
  | "showFindVoucher"
  | "showViewAccounts"
  | "visibleFilteredAccounts"
>) {
  const onEdit = canChangeExistingRecords ? model.openEditAccountDialog : undefined;
  const renderAccountSearchResults = () => model.accountsError && model.allAccounts.length === 0 ? null : model.searchTerm &&
                !displayLayout?.nodes?.length ? (
                <AccountSearchResults model={presentedSearchModel} />
              ) : (
                /* The grouped account table also powers search, showing group headings. */
                <AccountTable
                  filteredAccounts={visibleFilteredAccounts}
                  expandedParents={model.expandedParents}
                  toggleParent={model.toggleParent}
                  handleAccountChange={model.handleAccountChange}
                  hideBalances={model.hideBalances}
                  formatAmount={(amt) => model.formatAmountForAccount(amt, undefined)}
                  onEdit={onEdit}
                  displayLayout={displayLayout}
                  searchActive={!!model.searchTerm}
                  canArrange={canChangeExistingRecords && accountOrder.canArrange}
                  arranging={accountOrder.arranging}
                  onArrangeChange={accountOrder.setArranging}
                  onSwap={accountOrder.swap}
                  onMove={accountOrder.move}
                  isSavingOrder={accountOrder.isSaving}
                  filterScope={`${model.selectedCompany?.id ?? "none"}:${model.currentUser?.role ?? "viewer"}:${model.appMode}`}
                />
              );
  return (
    <Tabs
      value={activeAccountTab}
      onValueChange={(value) => setRequestedAccountTab(value as "view" | "find")}
      className="space-y-5"
    >
      {renderAccountsSections(phoneStatementOpen, showViewAccounts, showFindVoucher)}

      {showViewAccounts && (
        <TabsContent value="view" className="space-y-4">
          {!selectedAccount ? (
            <div className="space-y-4">
              <ZambiaCashCurrencyTransfer />
              {/* Search — command-palette style */}
              <SearchField
                value={model.searchTerm}
                onValueChange={model.setSearchTerm}
                placeholder="Search accounts by name or code…"
                className="h-12 rounded-2xl border-border bg-white/90 text-sm shadow-sm transition-colors focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/30 dark:bg-card dark:focus-visible:border-blue-500"
                data-testid="input-accounts-search"
                clearTestId="button-accounts-search-clear"
              />
              <AccountLoadError model={model} />
              {model.accountsLoading ? (
                <LoadingState title="Loading accounts…" />
              ) : renderAccountSearchResults()}
            </div>
          ) : (
            <>
              <AccountStatementView
                selectedAccount={presentedSelectedAccount ?? selectedAccount}
                onClose={closeSelectedAccount}
                periodFilter={model.periodFilter}
                setPeriodFilter={model.setPeriodFilter}
                onPeriodNavigate={model.onPeriodNavigate}
                vouchersWithBalance={presentedStatement.vouchersWithBalance}
                statementCustomerId={model.statementCustomerId}
                closingBalance={presentedStatement.closingBalance}
                openingBalance={presentedStatement.openingBalance}
                transactionsLoading={model.transactionsLoading}
                transactionError={model.transactionsQueryError?.message ?? null}
                onRetryTransactions={() => void model.refetchTransactions()}
                transactionsFetching={model.transactionsFetching}
                selectedVoucherIds={model.selectedVoucherIds}
                toggleSelectAll={model.toggleSelectAll}
                setShowBulkDeleteConfirm={model.setShowBulkDeleteConfirm}
                showDeletedVouchers={model.showDeletedVouchers}
                setShowDeletedVouchers={model.setShowDeletedVouchers}
                formatAmount={(amt) => model.formatAmountForAccount(amt, selectedAccount?.type)}
                hideBalances={model.hideBalances}
                printRef={model.printRef}
                appMode={model.appMode}
                formatDisplayDate={model.formatDisplayDate}
                toggleVoucherSelection={model.toggleVoucherSelection}
                handleOpenVoucher={model.handleOpenVoucher}
                waRule={selectedAccountIsLedger ? (model.waRule ?? null) : null}
                openWaRuleDialog={
                  selectedAccountIsLedger
                    ? model.openWaRuleDialog
                    : () => {
                        // WhatsApp statement rules only apply to ledger accounts.
                      }
                }
                sendWaStatementMutation={model.sendWaStatementMutation}
                isBrokerSupplier={false}
                factoryStatementLoading={false}
                brokerStatementLoading={false}
                statementScope={statementScope(model, selectedAccount)}
              />
            </>
          )}
        </TabsContent>
      )}

      {showFindVoucher && (
        <TabsContent value="find">
          <FindVoucherTab model={model} />
        </TabsContent>
      )}
    </Tabs>
  );
}

function renderAccountsSections(phoneStatementOpen: boolean, showViewAccounts: boolean, showFindVoucher: boolean) {
  return (
    <TabsList className={phoneStatementOpen ? "hidden" : undefined} aria-label="Accounts sections">
      {showViewAccounts && (
        <TabsTrigger value="view">
          <Layers className="h-4 w-4" /> View Accounts
        </TabsTrigger>
      )}
      {showFindVoucher && (
        <TabsTrigger value="find">
          <FileSearch className="h-4 w-4" /> Find Voucher
        </TabsTrigger>
      )}
    </TabsList>
  );
}

type AccountsState = ReturnType<typeof useAccountsState>;

function AccountLoadError({ model }: Pick<AccountsState, "model">) {
  if (!model.accountsError) return null;
  return (
    <ErrorState
      title="Could not load accounts"
      description={
        model.allAccounts.length > 0 ? "Showing the last loaded accounts." : model.accountsQueryError?.message
      }
      actionLabel="Try again"
      onAction={() => void model.refetchAccounts()}
      actionPending={model.accountsFetching}
      data-testid="accounts-error"
    />
  );
}

function statementScope(model: AccountsState["model"], selectedAccount: NonNullable<AccountsState["selectedAccount"]>) {
  return `${model.selectedCompany?.id ?? "none"}:${selectedAccount.type}:${selectedAccount.accountId}:${model.periodFilter.fromDate || "start"}:${model.periodFilter.toDate || "end"}`;
}
