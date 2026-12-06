// Extracted from ./AccountTable.tsx
import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import type { Account } from "./accountTypes";
import { sumAccountGroupDisplayUsd } from "./accountGroupDisplayUsd";
import type { AccountDisplayLayout } from "./DisplayAccountGroups";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { StopRowActivation } from "@/components/StopRowActivation";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";

const accountDirectoryColumns = defineLoadedTableColumns(
  ["name", "accountId"] as const,
  { name: "Account Name", accountId: "Account ID" },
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
  const { formatHistoricalBaseAmount } = useCurrencyContext();

  function fmtBalance(amount: number, type: string): string {
    void type;
    return formatHistoricalBaseAmount(amount);
  }
  const [showZeroBalances, setShowZeroBalances] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const layoutKey = (a: Account): string | null =>
    a.type === "displayGroup"
      ? a.id.slice("display:".length)
      : a.type === "ledger" && a.accountId > 0
        ? `ledger:${a.accountId}`
        : null;
  const moveButtons = (account: Account, siblings: Account[]) => {
    const key = layoutKey(account);
    if (!arranging || !canArrange || !key) return null;
    const ordered = siblings.filter(
      (a) => layoutKey(a) && (a.type === "displayGroup") === (account.type === "displayGroup")
    );
    const index = ordered.findIndex((a) => a.id === account.id);
    const previousKey = index > 0 ? layoutKey(ordered[index - 1]) : null;
    const nextKey = index >= 0 && index < ordered.length - 1 ? layoutKey(ordered[index + 1]) : null;
    return (
      <StopRowActivation className="inline-flex items-center shrink-0" as="span">
        <GripVertical className="h-3.5 w-3.5 text-muted-foreground hidden sm:block" />
        <Button
          size="icon"
          variant="ghost"
          className="h-7 w-7"
          aria-label={`Move ${account.name} up`}
          disabled={!previousKey || isSavingOrder}
          onClick={() => previousKey && onSwap?.(key, previousKey)}
        >
          <ArrowUp className="h-3.5 w-3.5" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          className="h-7 w-7"
          aria-label={`Move ${account.name} down`}
          disabled={!nextKey || isSavingOrder}
          onClick={() => nextKey && onSwap?.(key, nextKey)}
        >
          <ArrowDown className="h-3.5 w-3.5" />
        </Button>
      </StopRowActivation>
    );
  };

  // Display grouping is a pure projection: synthetic negative IDs are only used
  // for rendering, and no real account parentId / balance is ever mutated.
  const orderedAccounts = useMemo(() => {
    if (!displayLayout?.nodes?.length) return filteredAccounts;
    const groups = displayLayout.nodes.filter((n) => n.type === "group");
    const ledgerNodes = displayLayout.nodes.filter((n) => n.type === "ledger");
    const legacyGroupKeys = new Set(groups.map((n) => n.key));
    const groupIdByKey = new Map(groups.map((n, i) => [n.key, -(i + 1)]));
    const accountByKey = new Map(
      filteredAccounts.filter((a) => a.type === "ledger").map((a) => [`ledger:${a.accountId}`, a])
    );
    const groupedLedger = new Set<string>();
    const result: Account[] = [];
    const rootNodes = [...displayLayout.nodes.filter((n) => !n.parentKey)].sort((a, b) => a.order - b.order);
    for (const node of rootNodes) {
      if (node.type === "group") {
        const virtualId = groupIdByKey.get(node.key)!;
        const members = ledgerNodes
          .filter((n) => n.parentKey === node.key)
          .sort((a, b) => a.order - b.order)
          .map((n) => accountByKey.get(n.key))
          .filter((a): a is Account => !!a);
        for (const member of members) groupedLedger.add(`ledger:${member.accountId}`);
        const signedTotal = sumAccountGroupDisplayUsd(members);
        result.push({
          id: `display:${node.key}`,
          accountId: virtualId,
          type: "displayGroup",
          code: "",
          name: node.name || "Group",
          balance: signedTotal,
          balanceSide: signedTotal < 0 ? "Cr" : "Dr",
          active: true,
          subType: "Group",
        });
        result.push(...members.map((a) => ({ ...a, parentId: virtualId })));
      } else {
        const account = accountByKey.get(node.key);
        if (account && !groupedLedger.has(node.key)) result.push(account);
      }
    }
    const used = new Set(result.filter((a) => a.type !== "displayGroup").map((a) => a.id));
    // Untracked accounts and all non-ledger types retain their existing list order.
    result.push(
      ...filteredAccounts.filter(
        (a) =>
          !used.has(a.id) &&
          !(a.subType === "Group" && legacyGroupKeys.has(`group:legacy-${a.accountId}`) && Math.abs(a.balance) < 0.001)
      )
    );
    return result;
  }, [filteredAccounts, displayLayout]);

  const baseVisibleAccounts = useMemo(() => {
    if (showZeroBalances) return orderedAccounts;

    const nonZeroAccounts = orderedAccounts.filter((account) => Math.abs(Number(account.balance) || 0) > 0.001);
    const parentIdsWithVisibleChildren = new Set(nonZeroAccounts.map((account) => account.parentId).filter(Boolean));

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

  const accountIds = new Set(visibleAccounts.map((a) => a.accountId));
  const parents = visibleAccounts.filter((a) => !a.parentId || !accountIds.has(a.parentId));
  const childrenList = visibleAccounts.filter((a) => a.parentId && accountIds.has(a.parentId));
  const childMap = new Map<number, Account[]>();
  childrenList.forEach((child) => {
    if (child.parentId == null) return;
    const parentId = child.parentId;
    if (!childMap.has(parentId)) childMap.set(parentId, []);
    childMap.get(parentId)!.push(child);
  });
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
