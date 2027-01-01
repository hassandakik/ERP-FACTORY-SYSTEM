import type { Account, NetProfitAccount } from "./types";
import { accountDisplayBalance, debitSignedBalance, groupAccountsByParent } from "./accountMath";

/**
 * State, queries and derived values for the legacy Analytics page.
 *
 * Extracted so the page is a layout shell and each section panel is its own
 * file. Panels take this hook's return as one prop typed via ReturnType, which
 * avoids both a hand-maintained props interface that drifts and the
 * `props: any` shortcut that the no-type-escapes rule forbids.
 */

/**
 * Payroll expense groups are historical ledgers, not just current-period rows.
 * Workers can leave after being paid, but their account still needs to remain
 * visible under the group so the expense history is traceable.
 */
function keepsZeroBalanceChildren(parentName: string): boolean {
  const normalized = parentName.trim().toLowerCase();
  return normalized === "salary expense - workers" || normalized === "bonus expense - workers";
}

function childAccountsByParent(childrenList: NetProfitAccount[]) {
  const childMap = new Map<number, NetProfitAccount[]>();
  childrenList.forEach((c) => {
    if (!c.parentId) return;
    const siblings = childMap.get(c.parentId);
    if (siblings) siblings.push(c);
    else childMap.set(c.parentId, [c]);
  });
  return childMap;
}

/** One row of an Analytics account table, in screen order. */
export interface AccountLine {
  key: string;
  testId?: string;
  name: string;
  depth: number;
  balance: number;
  hasChildren: boolean;
  expanded: boolean;
  /** Opens the group, or the account's statement. */
  onOpen: () => void;
}

/** The accounts with activity, the payroll history under them, and the groups that hold them. */
function visibleNetProfitAccounts(accts: NetProfitAccount[]) {
  const payrollParentIds = new Set(accts.filter((a) => keepsZeroBalanceChildren(a.name)).map((a) => a.id));
  const activityAccounts = accts.filter((a) => Number(a.debit) !== 0 || Number(a.credit) !== 0);
  const payrollChildren = accts.filter((a) => a.parentId && payrollParentIds.has(a.parentId));
  const visibleById = new Map<number, NetProfitAccount>();
  [...activityAccounts, ...payrollChildren].forEach((account) => visibleById.set(account.id, account));
  const visibleAccounts = [...visibleById.values()];

  // Include group-parent accounts (zero-balance containers) when they have visible children.
  const visibleParentIds = new Set(visibleAccounts.flatMap((a) => (a.parentId ? [a.parentId] : [])));
  const groupParents = accts.filter(
    (a) => visibleParentIds.has(a.id) && Number(a.debit) === 0 && Number(a.credit) === 0
  );
  const allVisibleById = new Map<number, NetProfitAccount>();
  [...visibleAccounts, ...groupParents].forEach((account) => allVisibleById.set(account.id, account));
  return [...allVisibleById.values()];
}

const childAccountLine = (child: NetProfitAccount, onOpen: () => void): AccountLine => ({
  key: String(child.id),
  name: child.name,
  depth: 1,
  balance: Number(child.balance),
  hasChildren: false,
  expanded: false,
  onOpen,
});

type AccountMap = ReturnType<typeof groupAccountsByParent>["accountMap"];

/** A group shows when any account below it has a balance. */
function hasVisibleBalance(account: Account, accountMap: AccountMap, visited: Set<number> = new Set()): boolean {
  if (visited.has(account.accountId)) return false;
  const children = account.type === "ledger" ? (accountMap.get(account.accountId) ?? []) : [];
  if (children.length === 0) return debitSignedBalance(account) !== 0;
  const path = new Set(visited);
  path.add(account.accountId);
  return children.some((child) => hasVisibleBalance(child, accountMap, path));
}

/** An account whose group is not listed stands on its own. */
function groupsAndChildren(accounts: NetProfitAccount[]) {
  const ids = new Set(accounts.map((a) => a.id));
  const parents = accounts.filter((a) => !a.parentId || !ids.has(a.parentId));
  const children = accounts.filter((a) => a.parentId && ids.has(a.parentId));
  return { parents, childMap: childAccountsByParent(children) };
}

/**
 * Period expense balances are already net Dr-minus-Cr movements.
 * Group rows must not add credit movements as positive expenses.
 */
const netGroupBalance = (account: NetProfitAccount, children: NetProfitAccount[]) =>
  Number(account.balance) + children.reduce((sum, child) => sum + Number(child.balance), 0);

/**
 * The two account lists used by the Analytics panels.
 *
 * Split out of useAnalyticsLegacy because that hook reached 902 lines — two over
 * the repository limit — and a split that creates a new god file has not
 * actually split anything.
 */
export function useAccountLines(deps: {
  expandedAccounts: Set<number>;
  goToStatement: (accountId: number, customerId?: number, accountType?: string) => void;
  toggleAccount: (id: number) => void;
}) {
  const { expandedAccounts, goToStatement, toggleAccount } = deps;
  const netProfitAccountLines = (accts: NetProfitAccount[]): AccountLine[] => {
    const allVisible = visibleNetProfitAccounts(accts);

    const { parents, childMap } = groupsAndChildren(allVisible);

    return parents.flatMap((acc) => {
      const kids = childMap.get(acc.id) || [];
      const hasKids = kids.length > 0;
      const isExpanded = expandedAccounts.has(acc.id);
      const displayBalance = netGroupBalance(acc, kids);

      const openStatement = (id: number) => () => goToStatement(id, undefined, "ledger");
      const line: AccountLine = {
        key: String(acc.id),
        name: acc.name,
        depth: 0,
        balance: displayBalance,
        hasChildren: hasKids,
        expanded: isExpanded,
        onOpen: hasKids ? () => toggleAccount(acc.id) : openStatement(acc.id),
      };
      if (!hasKids || !isExpanded) return [line];
      return [line, ...kids.map((child) => childAccountLine(child, openStatement(child.id)))];
    });
  };

  // All four account-balance tabs display Dr-positive / Cr-negative values.
  // Render every hierarchy level, using the exact same rollup as the header/footer.
  const hierarchicalAccountLines = (accountList: Account[]): AccountLine[] => {
    const { parentAccounts, accountMap } = groupAccountsByParent(accountList);

    const linesOf = (account: Account, depth: number, ancestors: Set<number>): AccountLine[] => {
      if (ancestors.has(account.accountId) && account.type === "ledger") return [];
      const children = account.type === "ledger" ? (accountMap.get(account.accountId) ?? []) : [];
      const hasChildren = children.length > 0;
      const isExpanded = expandedAccounts.has(account.accountId);
      const displayBalance = accountDisplayBalance(account, accountMap);
      const visibleChildren = children.filter((child) => hasVisibleBalance(child, accountMap));
      if (!hasVisibleBalance(account, accountMap)) return [];

      const path = new Set(ancestors);
      if (account.type === "ledger") path.add(account.accountId);

      const line: AccountLine = {
        key: String(account.id),
        testId: `row-account-${account.id}`,
        name: account.name,
        depth,
        balance: displayBalance,
        hasChildren,
        expanded: isExpanded,
        onOpen: () =>
          hasChildren
            ? toggleAccount(account.accountId)
            : goToStatement(account.accountId, account.customerId, account.type),
      };
      if (!hasChildren || !isExpanded) return [line];
      return [line, ...visibleChildren.flatMap((child) => linesOf(child, depth + 1, path))];
    };

    return parentAccounts.flatMap((account) => linesOf(account, 0, new Set()));
  };

  return { netProfitAccountLines, hierarchicalAccountLines };
}
