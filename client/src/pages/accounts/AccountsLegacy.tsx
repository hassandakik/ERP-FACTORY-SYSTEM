/**
 * Accounts Overview (legacy) page shell.
 *
 * Keeps its route and default export. State, queries, mutations and forms live
 * in ./accountslegacy/useAccountsLegacyModel; the search results, find-voucher
 * tab, alter-account dialog and destructive confirmations are separate views
 * under ./accountslegacy. The account table, statement view and the existing
 * AccountDialogs bundle are unchanged.
 */
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { ChevronDown, Layers, Plus, Wallet } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { AccountDialogs } from "./AccountDialogs";
import { EditAccountDialog } from "../accountslegacy/EditAccountDialog";
import { AccountsConfirmDialogs } from "../accountslegacy/AccountsConfirmDialogs";
import { useAccountsState } from "./useAccountsState";
import { AccountsTabs } from "./AccountsTabs";
import { FactoryHubAccessState } from "../factory/FactoryHubAccessState";
import { voidAsync } from "@/lib/voidAsync";

function ignoreLegacyEditSubmit() {
  // The legacy view does not wire ledger editing; submitting the edit form is inert here.
}

function ignoreLegacyDeleteAccount() {
  // The legacy view does not wire account deletion from this dialog.
}

export default function Accounts() {
  const {
    model,
    unresolvedFactoryAccess,
    canChangeExistingRecords,
    selectedAccount,
    selectedAccountIsLedger,
    accountOrder,
    displayLayout,
    phoneStatementOpen,
    showViewAccounts,
    showFindVoucher,
    setRequestedAccountTab,
    activeAccountTab,
    visibleFilteredAccounts,
    presentedSelectedAccount,
    presentedStatement,
    presentedSearchModel,
    totalAccounts,
    accountsWithBalance,
    closeSelectedAccount,
    unifiedAccountingLinks,
  } = useAccountsState();

  const showAccountActions = showViewAccounts && !phoneStatementOpen;
  const countsAvailable = canDisplayCounts(model);
  return (
    <div className="relative space-y-6 pb-6" data-testid="accounts-overview">
      <PageHeader
        title="Accounts Overview"
        subtitle="View all accounts, balances, and transaction history"
        icon={
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-blue-200 bg-blue-50 text-blue-700 shadow-sm shadow-blue-500/10 dark:border-blue-400/25 dark:bg-blue-600/30 dark:text-blue-200">
            <Layers className="h-5 w-5" aria-hidden="true" />
          </span>
        }
      >
        {showAccountActions && hasRolePermission(model.currentUser?.role, "system.developer") && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" data-testid="button-unified-accounting-menu">
                Unified Accounting
                <ChevronDown className="ms-1 h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {unifiedAccountingLinks.map((link) => (
                <DropdownMenuItem
                  key={link.testId}
                  data-testid={link.testId}
                  onSelect={() => model.navigate(`${model.modePrefix}/accounting/${link.path}`)}
                >
                  {link.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {showAccountActions && hasRolePermission(model.currentUser?.role, "system.admin") && (
          <Button
            variant="outline"
            data-testid="button-account-groups"
            className="h-10 rounded-xl border-border bg-white/80 px-4 font-semibold shadow-sm transition-all hover:border-blue-300 hover:bg-blue-50 dark:bg-slate-900/70 dark:hover:border-blue-500/60 dark:hover:bg-blue-950/50"
            onClick={() => model.navigate(`${model.modePrefix}/account-groups`)}
          >
            <Layers className="w-4 h-4 me-2" /> Account Groups
          </Button>
        )}
        {showAccountActions && (
          <Button
            data-testid="button-create-account"
            className="h-10 rounded-xl bg-blue-600 px-5 font-semibold text-white shadow-md shadow-blue-600/20 transition-all hover:bg-blue-700 dark:shadow-blue-900/40"
            disabled={!model.selectedCompany}
            onClick={() => model.navigate(`${model.modePrefix}/create`)}
          >
            <Plus className="w-4 h-4 me-2" /> Create
          </Button>
        )}
      </PageHeader>

      {showAccountActions && activeAccountTab === "view" && !selectedAccount && (
        <AccountFigures
          countsAvailable={countsAvailable}
          totalAccounts={totalAccounts}
          accountsWithBalance={accountsWithBalance}
          hideBalances={model.hideBalances}
        />
      )}

      {showViewAccounts && (
        <AccountDialogs
          bankToEdit={model.bankToEdit}
          setBankToEdit={model.setBankToEdit}
          bankForm={model.bankForm}
          onBankSubmit={model.onBankSubmit}
          updateBankMutation={model.updateBankMutation}
          deleteBankMutation={model.deleteBankMutation}
          handleDeleteBankAccount={model.handleDeleteBankAccount}
          accountToEdit={model.accountToEdit}
          setAccountToEdit={model.setAccountToEdit}
          supplierToEdit={model.supplierToEdit}
          setSupplierToEdit={model.setSupplierToEdit}
          customerToEdit={model.customerToEdit}
          setCustomerToEdit={model.setCustomerToEdit}
          employeeToEdit={model.employeeToEdit}
          setEmployeeToEdit={model.setEmployeeToEdit}
          editForm={model.editForm}
          onEditSubmit={ignoreLegacyEditSubmit}
          updateLedgerMutation={{}}
          handleDeleteAccount={ignoreLegacyDeleteAccount}
          pendingDelete={model.pendingDelete}
          setPendingDelete={model.setPendingDelete}
          waRuleDialogOpen={model.waRuleDialogOpen}
          setWaRuleDialogOpen={model.setWaRuleDialogOpen}
          waChatSearch={model.waChatSearch}
          setWaChatSearch={model.setWaChatSearch}
          waRuleDraft={model.waRuleDraft}
          setWaRuleDraft={model.setWaRuleDraft}
          filteredWaChats={model.filteredWaChats}
          saveWaRuleMutation={model.saveWaRuleMutation}
          waChatsLoading={model.waChatsLoading}
          waChatsError={model.waChatsError}
          refetchWaChats={voidAsync(model.refetchWaChats)}
        />
      )}

      {unresolvedFactoryAccess ? (
        <FactoryHubAccessState query={unresolvedFactoryAccess} companyId={model.selectedCompany?.id} />
      ) : activeAccountTab ? (
        <AccountsTabs
          accountOrder={accountOrder}
          activeAccountTab={activeAccountTab}
          canChangeExistingRecords={canChangeExistingRecords}
          closeSelectedAccount={closeSelectedAccount}
          displayLayout={displayLayout}
          model={model}
          phoneStatementOpen={phoneStatementOpen}
          presentedSearchModel={presentedSearchModel}
          presentedSelectedAccount={presentedSelectedAccount}
          presentedStatement={presentedStatement}
          selectedAccount={selectedAccount}
          selectedAccountIsLedger={selectedAccountIsLedger}
          setRequestedAccountTab={setRequestedAccountTab}
          showFindVoucher={showFindVoucher}
          showViewAccounts={showViewAccounts}
          visibleFilteredAccounts={visibleFilteredAccounts}
        />
      ) : (
        <RestrictedTabsState />
      )}

      {/* ── Edit Account Dialog ─────────────────────────────────────────── */}
      {showViewAccounts && <EditAccountDialog model={model} />}

      {showViewAccounts && <AccountsConfirmDialogs model={model} />}
    </div>
  );
}

function canDisplayCounts(model: ReturnType<typeof useAccountsState>["model"]) {
  return !model.accountsLoading && !model.accountsError && Boolean(model.selectedCompany);
}

function AccountFigures({
  countsAvailable,
  totalAccounts,
  accountsWithBalance,
  hideBalances,
}: {
  countsAvailable: boolean;
  totalAccounts: number;
  accountsWithBalance: number;
  hideBalances: boolean;
}) {
  return (
    <section
      className="grid gap-3 sm:grid-cols-2"
      aria-label="Accounts overview figures"
      data-testid="accounts-summary"
    >
      <div className="flex items-center gap-4 rounded-2xl border border-emerald-200/70 bg-white p-4 shadow-sm dark:border-emerald-500/20 dark:bg-card ">
        <span className="rounded-xl bg-success-soft p-3 text-success-soft-foreground">
          <Layers className="h-6 w-6" aria-hidden="true" />
        </span>
        <div>
          <p className="text-sm text-muted-foreground">Total Accounts</p>
          <p className="text-2xl font-bold tabular-nums" data-testid="accounts-total-count">
            {countsAvailable ? totalAccounts.toLocaleString() : "—"}
          </p>
        </div>
      </div>
      {!hideBalances && (
        <div className="flex items-center gap-4 rounded-2xl border border-blue-200/70 bg-white p-4 shadow-sm dark:border-blue-500/20 dark:bg-card ">
          <span className="rounded-xl bg-blue-500/15 p-3 text-blue-600 dark:text-sky-300">
            <Wallet className="h-6 w-6" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm text-muted-foreground">Accounts with Balance</p>
            <p className="text-2xl font-bold tabular-nums" data-testid="accounts-with-balance-count">
              {countsAvailable ? accountsWithBalance.toLocaleString() : "—"}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
