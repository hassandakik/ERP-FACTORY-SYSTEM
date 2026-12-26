// Extracted from ./AccountTable.tsx
import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import type { Account } from "./accountTypes";
import { indexMoveTargets, layoutKey, orderAccountsForDisplay, partitionAccountRows } from "./accountTableProjection";
import type { AccountDisplayLayout } from "./DisplayAccountGroups";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { StopRowActivation } from "@/components/StopRowActivation";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { accountsText } from "@/i18n/catalog/accounts";

const accountDirectoryColumns = defineLoadedTableColumns(
  ["name", "accountId"] as const,
  {
    get name() {
      return accountsText("accounts.accountName");
    },
    get accountId() {
      return accountsText("accounts.accountId");
    },
  },
  { name: "text", accountId: "number" },
  {
    name: (account: Account) => account.name || null,
    accountId: (account: Account) => (account.accountId > 0 ? String(account.accountId) : null),
  }
);

export interface AccountTableProps {
  filteredAccounts: Account[];
  expandedParents: Set<string>;
  toggleParent: (id: string) => void;
  handleAccountChange: (id: string) => void;
  hideBalances: boolean;
  formatAmount: (amt: number) => string;
  onEdit?: (account: Account) => void;
  displayLayout?: AccountDisplayLayout;
  canArrange?: boolean;
  arranging?: boolean;
  onArrangeChange?: (next: boolean) => void;
  onSwap?: (key: string, targetKey: string) => void;
  onMove?: (key: string, targetKey: string) => void;
  isSavingOrder?: boolean;
  searchActive?: boolean;
  filterScope: string;
}

export function useAccountTableState(
  arranging: Exclude<AccountTableProps["arranging"], undefined>,
  canArrange: Exclude<AccountTableProps["canArrange"], undefined>,
  isSavingOrder: Exclude<AccountTableProps["isSavingOrder"], undefined>,
  onSwap: AccountTableProps["onSwap"],
  displayLayout: AccountTableProps["displayLayout"],
  filteredAccounts: AccountTableProps["filteredAccounts"],
  filterScope: string
) {
  const { formatAmount: formatDisplayAmount } = useCurrencyContext();

  function fmtBalance(amount: number, type: string): string {
    void type;
    return formatDisplayAmount(amount);
  }
  const [showZeroBalances, setShowZeroBalances] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);

  // Display grouping is a pure projection: synthetic negative IDs are only used
  // for rendering, and no real account parentId / balance is ever mutated.
  const orderedAccounts = useMemo(
    () => orderAccountsForDisplay(filteredAccounts, displayLayout),
    [filteredAccounts, displayLayout]
  );

  const baseVisibleAccounts = useMemo(() => {
    if (showZeroBalances) return orderedAccounts;

    const nonZeroAccounts = orderedAccounts.filter((account) => Math.abs(Number(account.balance) || 0) > 0.001);
    const parentIdsWithVisibleChildren = new Set(
      nonZeroAccounts.map((account) => account.displayParentId ?? account.parentId).filter(Boolean)
    );

    return orderedAccounts.filter(
      (account) => Math.abs(Number(account.balance) || 0) > 0.001 || parentIdsWithVisibleChildren.has(account.accountId)
    );
  }, [orderedAccounts, showZeroBalances]);

  const headers = useLoadedTableColumnMenus(
    baseVisibleAccounts,
    accountDirectoryColumns,
    filterScope,
    "account-directory"
  );
  const visibleAccounts = headers.filteredRows;

  const { parents, childMap } = useMemo(() => partitionAccountRows(visibleAccounts), [visibleAccounts]);
  const moveTargets = useMemo(
    () => (arranging && canArrange ? indexMoveTargets(parents, childMap) : null),
    [arranging, canArrange, parents, childMap]
  );
  const moveButtons = (account: Account) => renderMoveButtons(account, moveTargets, isSavingOrder, onSwap);
  return {
    fmtBalance,
    showZeroBalances,
    setShowZeroBalances,
    dragging,
    setDragging,
    layoutKey,
    moveButtons,
    parents,
    childMap,
    headers,
  };
}

function renderMoveButtons(
  account: Account,
  moveTargets: ReturnType<typeof indexMoveTargets> | null,
  isSavingOrder: boolean,
  onSwap: AccountTableProps["onSwap"]
) {
  const key = layoutKey(account);
  const target = moveTargets?.get(account);
  if (!target || !key) return null;
  const { previousKey, nextKey } = target;
  return (
    <StopRowActivation className="inline-flex items-center shrink-0" as="span">
      <GripVertical className="h-3.5 w-3.5 text-muted-foreground hidden sm:block" />
      <Button
        size="icon"
        variant="ghost"
        className="h-7 w-7"
        aria-label={accountsText("accounts.moveUpText", { name: account.name })}
        disabled={!previousKey || isSavingOrder}
        onClick={() => previousKey && onSwap?.(key, previousKey)}
      >
        <ArrowUp className="h-3.5 w-3.5" />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        className="h-7 w-7"
        aria-label={accountsText("accounts.moveDownText", { name: account.name })}
        disabled={!nextKey || isSavingOrder}
        onClick={() => nextKey && onSwap?.(key, nextKey)}
      >
        <ArrowDown className="h-3.5 w-3.5" />
      </Button>
    </StopRowActivation>
  );
}
