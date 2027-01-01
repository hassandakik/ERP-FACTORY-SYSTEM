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
import { ChevronDown, Layers } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { QUIET_HEADER_CLASS } from "@/components/pageLook";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { AccountDialogs } from "./AccountDialogs";
import { EditAccountDialog } from "../accountslegacy/EditAccountDialog";
import { AccountsConfirmDialogs } from "../accountslegacy/AccountsConfirmDialogs";
import { useAccountsState } from "./useAccountsState";
import { AccountFigures } from "./AccountFigures";
import { AccountsTabs } from "./AccountsTabs";
import { CreateAccountButton } from "./CreateAccountButton";
import { FactoryHubAccessState } from "../factory/FactoryHubAccessState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

export default function Accounts() {
  const { t } = useModuleTranslation(accountsCatalog);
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
    accountCounts,
    closeSelectedAccount,
    unifiedAccountingLinks,
  } = useAccountsState();

  const showAccountActions = showViewAccounts && !phoneStatementOpen;
  return (
    <div className="relative space-y-4 pb-6" data-testid="accounts-overview">
      <div className={QUIET_HEADER_CLASS}>
        <PageHeader title={t("accounts.accountsOverview")} subtitle={t("accounts.viewAllAccountsBalances")}>
          {showAccountActions && hasRolePermission(model.currentUser?.role, "system.developer") && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" data-testid="button-unified-accounting-menu">
                  {t("accounts.unifiedAccounting")}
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
            <AccountGroupsButton model={model} />
          )}
          {showAccountActions && <CreateAccountButton model={model} />}
        </PageHeader>
      </div>

      {showViewAccounts && (
        <AccountDialogs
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
          figures={
            <AccountFigures
              model={model}
              counts={accountCounts}
              visible={showAccountActions}
              activeAccountTab={activeAccountTab}
              selectedAccount={selectedAccount}
            />
          }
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

function AccountGroupsButton({ model }: { model: ReturnType<typeof useAccountsState>["model"] }) {
  const { t } = useModuleTranslation(accountsCatalog);
  return (
    <Button
      variant="outline"
      data-testid="button-account-groups"
      onClick={() => model.navigate(`${model.modePrefix}/account-groups`)}
    >
      <Layers className="w-4 h-4 me-2" /> {t("accounts.accountGroups")}
    </Button>
  );
}
