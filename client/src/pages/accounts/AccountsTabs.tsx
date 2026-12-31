// Extracted from ./AccountsLegacy.tsx
import type { ReactNode } from "react";
import { FileSearch, Layers } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AccountsListCard } from "./AccountsListCard";
import { AccountStatementView } from "./AccountStatementView";
import { ZambiaCashCurrencyTransfer } from "./ZambiaCashCurrencyTransfer";
import { FindVoucherTab } from "../accountslegacy/FindVoucherTab";
import { useAccountsState } from "./useAccountsState";
import { accountsText, AccountsMessage } from "@/i18n/catalog/accounts";

export function AccountsTabs({
  accountOrder,
  activeAccountTab,
  canChangeExistingRecords,
  closeSelectedAccount,
  displayLayout,
  figures,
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
> & {
  /** The cards under the tabs. */
  figures: ReactNode;
}) {
  return (
    <Tabs
      value={activeAccountTab}
      onValueChange={(value) => setRequestedAccountTab(value as "view" | "find")}
      className="space-y-4"
    >
      {renderAccountsSections(phoneStatementOpen, showViewAccounts, showFindVoucher)}
      {figures}

      {showViewAccounts && (
        <TabsContent value="view" className="space-y-4">
          {!selectedAccount ? (
            <div className="space-y-4">
              <ZambiaCashCurrencyTransfer />
              <AccountsListCard
                accountOrder={accountOrder}
                canChangeExistingRecords={canChangeExistingRecords}
                displayLayout={displayLayout}
                model={model}
                presentedSearchModel={presentedSearchModel}
                visibleFilteredAccounts={visibleFilteredAccounts}
              />
            </div>
          ) : (
            <>
              <AccountStatementView
                selectedAccount={presentedSelectedAccount ?? selectedAccount}
                onClose={closeSelectedAccount}
                period={{
                  periodFilter: model.periodFilter,
                  setPeriodFilter: model.setPeriodFilter,
                  onPeriodNavigate: model.onPeriodNavigate,
                }}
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
    <TabsList
      className={phoneStatementOpen ? "hidden" : undefined}
      aria-label={accountsText("accounts.accountsSections")}
    >
      {showViewAccounts && (
        <TabsTrigger value="view">
          <Layers className="h-4 w-4" /> <AccountsMessage k="accounts.viewAccounts" />
        </TabsTrigger>
      )}
      {showFindVoucher && (
        <TabsTrigger value="find">
          <FileSearch className="h-4 w-4" /> <AccountsMessage k="accounts.findVoucher" />
        </TabsTrigger>
      )}
    </TabsList>
  );
}

type AccountsState = ReturnType<typeof useAccountsState>;

function statementScope(model: AccountsState["model"], selectedAccount: NonNullable<AccountsState["selectedAccount"]>) {
  return `${model.selectedCompany?.id ?? "none"}:${selectedAccount.type}:${selectedAccount.accountId}:${model.periodFilter.fromDate || "start"}:${model.periodFilter.toDate || "end"}`;
}
