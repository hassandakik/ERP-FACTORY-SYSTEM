import { useMemo } from "react";
import { AccountDirectoryChunks } from "./AccountDirectoryChunks";
import { ErpListTable } from "@/erp-core";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/page-state";
import { AccountTableToolbar } from "./AccountTableToolbar";
import { useAccountTableState, type AccountTableProps } from "./useAccountTableState";
import { renderAccountTableParent, renderAccountTableChild } from "./renderAccountTableRowGroup";

function AccountTableBody({
  tableProps,
  tableState,
}: {
  tableProps: AccountTableProps;
  tableState: ReturnType<typeof useAccountTableState>;
}) {
  const { expandedParents, searchActive, hideBalances } = tableProps;
  const { parents, childMap } = tableState;
  const rows = useMemo(
    () =>
      parents.flatMap((account) => {
        const expanded = searchActive || expandedParents.has(account.id);
        const parent = { account, child: false, expanded };
        const kids = expanded ? childMap.get(account.accountId) : undefined;
        return kids ? [parent, ...kids.map((account) => ({ account, child: true, expanded: false }))] : [parent];
      }),
    [parents, childMap, searchActive, expandedParents]
  );
  const actions = { ...tableProps, ...tableState };
  return rows.length > 0 ? (
    <AccountDirectoryChunks
      table
      columns={hideBalances ? 1 : 2}
      count={rows.length}
      render={(start, end) =>
        rows
          .slice(start, end)
          .map((row) =>
            row.child
              ? renderAccountTableChild(row.account, actions)
              : renderAccountTableParent(row.account, row.expanded, actions)
          )
      }
    />
  ) : (
    <TableBody>
      <TableRow>
        <TableCell colSpan={hideBalances ? 1 : 2}>
          <EmptyState title="No accounts found." />
        </TableCell>
      </TableRow>
    </TableBody>
  );
}

export function AccountTable(props: AccountTableProps) {
  const { arranging = false, canArrange = false, isSavingOrder = false, hideBalances } = props;
  const tableState = useAccountTableState(
    arranging,
    canArrange,
    isSavingOrder,
    props.onSwap,
    props.displayLayout,
    props.filteredAccounts
  );
  return (
    <div className="space-y-3">
      <AccountTableToolbar
        canArrange={canArrange}
        arranging={arranging}
        isSavingOrder={isSavingOrder}
        onArrangeChange={props.onArrangeChange}
        showZeroBalances={tableState.showZeroBalances}
        setShowZeroBalances={tableState.setShowZeroBalances}
      />

      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-card shadow-sm dark:border-[#2c4267] dark:bg-[#0b1425]">
        {/* Fixed layout on phones so long account names truncate instead of pushing balances off-screen. */}
        <ErpListTable pageKey="account-list" className="max-sm:table-fixed" scrollLabel="ERP accounts">
          <TableHeader>
            <TableRow className="border-b border-slate-200/80 bg-slate-100/80 hover:bg-slate-100/80 dark:border-blue-800/60 dark:bg-[#1d3354] dark:hover:bg-[#1d3354]">
              <TableHead className="h-10 pl-5 text-xs font-semibold text-slate-700 dark:text-slate-100">
                Account Name / Code
              </TableHead>
              {!hideBalances && (
                <TableHead className="h-10 text-right pr-5 text-xs font-semibold text-slate-700 dark:text-slate-100">
                  Balance
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <AccountTableBody tableProps={props} tableState={tableState} />
        </ErpListTable>
      </div>
    </div>
  );
}
