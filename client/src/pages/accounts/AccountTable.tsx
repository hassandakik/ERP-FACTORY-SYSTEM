import { useMemo } from "react";
import { DirectoryChunks } from "@/components/DirectoryChunks";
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
    <DirectoryChunks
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
    props.filteredAccounts,
    props.filterScope
  );
  const { headers } = tableState;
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

      {headers.active && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>Showing {headers.filteredRows.length} matching account rows.</span>
          <button type="button" className="underline" onClick={headers.clear}>
            Clear column filters
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-1 sm:hidden" aria-label="Account directory column filters">
        {headers.render("name", "mobile")}
        {headers.render("accountId", "mobile")}
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-card shadow-sm dark:border-[#2c4267] dark:bg-[#0b1425]">
        {/* Fixed layout on phones so long account names truncate instead of pushing balances off-screen.
            A fixed table takes its column widths from the first row, so the balance width sits on the
            header cell too; on the body cell alone the columns split 50/50 and squeezed the names. */}
        <ErpListTable pageKey="account-list" className="max-sm:table-fixed" scrollLabel="ERP accounts">
          <TableHeader>
            <TableRow className="border-b border-slate-200/80 bg-slate-100/80 hover:bg-slate-100/80 dark:border-blue-800/60 dark:bg-[#1d3354] dark:hover:bg-[#1d3354]">
              <TableHead className="h-10 ps-5 text-xs font-semibold text-foreground">
                <span className="sm:hidden">Account Name / Code</span>
                <div className="hidden flex-wrap items-center gap-1 sm:flex">
                  {headers.render("name", "desktop")}
                  {headers.render("accountId", "desktop")}
                </div>
              </TableHead>
              {!hideBalances && (
                <TableHead className="h-10 text-end pe-5 text-xs font-semibold text-foreground max-sm:w-28 max-sm:pe-3">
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
