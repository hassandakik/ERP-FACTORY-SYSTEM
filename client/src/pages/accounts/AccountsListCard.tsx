import { SURFACE_CLASS } from "@/components/pageLook";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { SearchField } from "@/components/ui/search-field";
import { accountsCatalog, accountsText } from "@/i18n/catalog/accounts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { cn } from "@/lib/utils";
import { AccountSearchResults } from "../accountslegacy/AccountSearchResults";
import { AccountTable } from "./AccountTable";
import type { useAccountsState } from "./useAccountsState";

type AccountsState = ReturnType<typeof useAccountsState>;

/** The search box and the account table in one card. */
export function AccountsListCard({
  accountOrder,
  canChangeExistingRecords,
  displayLayout,
  model,
  presentedSearchModel,
  visibleFilteredAccounts,
}: Pick<
  AccountsState,
  | "accountOrder"
  | "canChangeExistingRecords"
  | "displayLayout"
  | "model"
  | "presentedSearchModel"
  | "visibleFilteredAccounts"
>) {
  const { t } = useModuleTranslation(accountsCatalog);
  const onEdit = canChangeExistingRecords ? model.openEditAccountDialog : undefined;
  const renderAccountSearchResults = () =>
    model.accountsError && model.allAccounts.length === 0 ? null : model.searchTerm && !displayLayout?.nodes?.length ? (
      <div className="w-full border-t">
        <AccountSearchResults model={presentedSearchModel} />
      </div>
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
        order={{ ...accountOrder, canArrange: canChangeExistingRecords && accountOrder.canArrange }}
        filterScope={`${model.selectedCompany?.id ?? "none"}:${model.currentUser?.role ?? "viewer"}:${model.appMode}`}
      />
    );
  return (
    <div className={cn(SURFACE_CLASS, "flex flex-wrap items-center gap-2 pt-3 sm:pt-4")}>
      <AccountSearchField value={model.searchTerm} onValueChange={model.setSearchTerm} />
      <AccountLoadError model={model} />
      {model.accountsLoading ? (
        <LoadingState title={t("accounts.loadingAccounts")} className="w-full" />
      ) : (
        renderAccountSearchResults()
      )}
    </div>
  );
}

function AccountLoadError({ model }: Pick<AccountsState, "model">) {
  const { t } = useModuleTranslation(accountsCatalog);
  if (!model.accountsError) return null;
  return (
    <ErrorState
      title={t("accounts.couldNotLoadAccounts")}
      description={
        model.allAccounts.length > 0 ? t("accounts.showingTheLastLoaded") : model.accountsQueryError?.message
      }
      actionLabel={t("accounts.tryAgain")}
      onAction={() => void model.refetchAccounts()}
      actionPending={model.accountsFetching}
      className="w-full"
      data-testid="accounts-error"
    />
  );
}

function AccountSearchField({ value, onValueChange }: { value: string; onValueChange: (value: string) => void }) {
  return (
    <SearchField
      value={value}
      onValueChange={onValueChange}
      placeholder={accountsText("accounts.searchAccountsByName")}
      wrapperClassName="mx-3 min-w-[min(100%-1.5rem,16rem)] flex-1 sm:mx-4"
      data-testid="input-accounts-search"
      clearTestId="button-accounts-search-clear"
    />
  );
}
