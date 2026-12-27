import { Card } from "@/components/ui/card";
import { SearchField } from "@/components/ui/search-field";
import { Button } from "@/components/ui/button";
import { Plus, Loader2 } from "lucide-react";
import { useAccountSidebarState, type AccountSidebarProps } from "./useAccountSidebarState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";
export type { Account, VoucherEntry } from "./useAccountSidebarState";

export default function AccountSidebar({
  accounts: _accounts,
  filteredAccounts,
  onSelectAccount,
  searchValue,
  onSearchChange,
  selectedAccountId,
  selectedAccountType,
  highlightedIndex,
  onHighlightedIndexChange,
  entries = [],
  mode = "payment",
  paymentAccountId = 0,
  paymentAccountType = "",
  voucherTotal = 0,
  postedEffect,
  onCreateAccount,
  isFactoryCompany = false,
  onAutoCreateAccount,
  isAutoCreating = false,
  activeTargetLabel,
}: AccountSidebarProps) {
  const { t, tNode } = useModuleTranslation(accountsCatalog);
  const {
    searchInputRef,
    listRef,
    usedAccountKeys,
    isGrouped,
    usedCount,
    handleAutoCreate,
    handleKeyDown,
    getProjectedBalance,
    formatBalance,
    getBalanceColorClass,
  } = useAccountSidebarState({
    filteredAccounts,
    onSelectAccount,
    searchValue,
    highlightedIndex,
    onHighlightedIndexChange,
    entries,
    mode,
    paymentAccountId,
    paymentAccountType,
    voucherTotal,
    postedEffect,
    isFactoryCompany,
    onAutoCreateAccount,
  });

  return (
    <Card className="voucher-account-panel flex flex-col h-full">
      <div className="p-4 border-b">
        <div className="flex items-center justify-between mb-3">
          <SelectAccountSection activeTargetLabel={activeTargetLabel} />
          {onCreateAccount && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onCreateAccount}
              data-testid="button-create-new-account"
            >
              <Plus className="h-4 w-4 me-1" />
              {t("accounts.new")}
            </Button>
          )}
        </div>

        <SearchField
          ref={searchInputRef}
          placeholder={isFactoryCompany ? t("accounts.typeExpenseNameEnter") : t("accounts.searchAccounts")}
          value={searchValue}
          onValueChange={onSearchChange}
          onKeyDown={voidAsync(handleKeyDown)}
          loading={isAutoCreating}
          data-testid="input-search-account"
        />

        <div className="flex items-center justify-between gap-2 mt-2">
          <p className="text-[11px] text-muted-foreground font-mono tabular-nums" data-testid="text-account-count">
            {searchValue.trim()
              ? t("accounts.showing", { count: String(filteredAccounts.length), count2: _accounts.length })
              : t("accounts.accounts", { count: String(_accounts.length) })}
          </p>
          <p className="text-[11px] text-muted-foreground hidden sm:block pointer-coarse:hidden">
            <kbd className="px-1 py-0.5 bg-muted rounded-sm text-[11px]">↑↓</kbd>{" "}
            {tNode("accounts.moveSelect", {
              kbd: <kbd className="px-1 py-0.5 bg-muted rounded-sm text-[11px] ms-1">↵</kbd>,
            })}
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3" ref={listRef}>
        <div className="space-y-1">
          {filteredAccounts.length === 0 ? (
            <div className="text-center py-6 text-sm text-muted-foreground">
              {isFactoryCompany && searchValue.trim() && onAutoCreateAccount ? (
                <div className="space-y-3">
                  <p>{tNode("accounts.noMatch", { searchValue: searchValue.trim() })}</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={voidAsync(handleAutoCreate)}
                    disabled={isAutoCreating}
                    data-testid="button-create-account-inline"
                    className="gap-1.5"
                  >
                    {isAutoCreating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    {tNode("accounts.create", { searchValue: searchValue.trim() })}
                  </Button>
                  <p className="text-xs pointer-coarse:hidden">
                    {t("accounts.press")} <kbd className="px-1.5 py-0.5 bg-muted rounded-sm">Enter</kbd>
                  </p>
                </div>
              ) : (
                t("accounts.noAccountsFound")
              )}
            </div>
          ) : (
            filteredAccounts.map((account, idx) => {
              const isSelected = account.id === selectedAccountId && account.type === selectedAccountType;
              const isHighlighted = idx === highlightedIndex;
              const projectedBalance = getProjectedBalance(account);
              const hasProjection = projectedBalance !== (account.balance ?? 0);
              const isUsed = isGrouped && usedAccountKeys.has(`${account.type}:${account.id}`);

              // Group headings only appear in the unsearched browse list, where
              // `useSidebarSync` has floated the voucher's own accounts to the front.
              const heading = !isGrouped
                ? null
                : idx === 0
                  ? t("accounts.inThisVoucher")
                  : idx === usedCount
                    ? t("accounts.allAccounts")
                    : null;

              return (
                <div key={`${account.type}-${account.id}`}>
                  {heading && (
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-2 pt-2 pb-1">
                      {heading}
                    </p>
                  )}
                  <button
                    data-index={idx}
                    onClick={() => onSelectAccount(account)}
                    className={`w-full text-start px-2 py-2 rounded-md hover-elevate active-elevate-2 transition-colors ${
                      isSelected ? "ring-2 ring-primary" : ""
                    } ${isHighlighted ? "bg-accent" : ""} ${
                      isUsed ? "shadow-[inset_2px_0_0_hsl(var(--primary))]" : ""
                    }`}
                    data-testid={`account-${idx}`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium truncate">
                          {account.name || t("accounts.unnamedAccount")}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-0.5">
                        {hasProjection && (
                          <div className="text-xs text-muted-foreground font-mono tabular-nums line-through">
                            {formatBalance(account.balance)}
                          </div>
                        )}
                        <div
                          className={`text-xs font-mono tabular-nums font-semibold shrink-0 ${getBalanceColorClass(projectedBalance, account.type)}`}
                        >
                          {formatBalance(projectedBalance)}
                        </div>
                      </div>
                    </div>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </Card>
  );
}

function SelectAccountSection({ activeTargetLabel }: { activeTargetLabel: AccountSidebarProps["activeTargetLabel"] }) {
  const { t, tNode } = useModuleTranslation(accountsCatalog);
  return (
    <div className="min-w-0">
      <span className="text-sm font-medium">{t("accounts.selectAccount")}</span>
      {activeTargetLabel && (
        <p className="text-xs text-muted-foreground mt-0.5 truncate" data-testid="text-active-target">
          {tNode("accounts.selecting", {
            activeTargetLabel: <span className="font-medium text-foreground">{activeTargetLabel}</span>,
          })}
        </p>
      )}
    </div>
  );
}
