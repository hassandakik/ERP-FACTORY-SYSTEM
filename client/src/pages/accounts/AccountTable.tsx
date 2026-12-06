import { ErpListTable } from "@/erp-core";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/page-state";
import { AccountTableToolbar } from "./AccountTableToolbar";
import { useAccountTableState, type AccountTableProps } from "./useAccountTableState";
import { renderAccountTableRowGroup } from "./renderAccountTableRowGroup";

export function AccountTable({
  filteredAccounts,
  expandedParents,
  toggleParent,
  handleAccountChange,
  hideBalances,
  onEdit,
  displayLayout,
  canArrange = false,
  arranging = false,
  onArrangeChange,
  onSwap,
  onMove,
  isSavingOrder = false,
  searchActive = false,
  filterScope,
}: AccountTableProps) {
  const tableState = useAccountTableState(
    arranging,
    canArrange,
    isSavingOrder,
    onSwap,
    displayLayout,
    filteredAccounts,
    filterScope
  );
  const {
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
  } = tableState;

  return (
    <div className="space-y-3">
      <AccountTableToolbar
        canArrange={canArrange}
        arranging={arranging}
        isSavingOrder={isSavingOrder}
        onArrangeChange={onArrangeChange}
        showZeroBalances={showZeroBalances}
        setShowZeroBalances={setShowZeroBalances}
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
        {/* Fixed layout on phones so long account names truncate instead of pushing balances off-screen. */}
        <ErpListTable pageKey="account-list" className="max-sm:table-fixed" scrollLabel="ERP accounts">
          <TableHeader>
            <TableRow className="border-b border-slate-200/80 bg-slate-100/80 hover:bg-slate-100/80 dark:border-blue-800/60 dark:bg-[#1d3354] dark:hover:bg-[#1d3354]">
              <TableHead className="h-10 pl-5 text-xs font-semibold text-slate-700 dark:text-slate-100">
                <span className="sm:hidden">Account Name / Code</span>
                <div className="hidden flex-wrap items-center gap-1 sm:flex">
                  {headers.render("name", "desktop")}
                  {headers.render("accountId", "desktop")}
                </div>
              </TableHead>
              {!hideBalances && (
                <TableHead className="h-10 text-right pr-5 text-xs font-semibold text-slate-700 dark:text-slate-100">
                  Balance
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {parents.map((account) => {
              return renderAccountTableRowGroup(
                { childMap, layoutKey, setDragging, dragging, moveButtons, parents, fmtBalance },
                account,
                searchActive,
                expandedParents,
                arranging,
                onMove,
                toggleParent,
                handleAccountChange,
                onEdit,
                hideBalances
              );
            })}

            {parents.length === 0 && (
              <TableRow>
                <TableCell colSpan={hideBalances ? 1 : 2}>
                  <EmptyState title="No accounts found." />
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </ErpListTable>
      </div>
    </div>
  );
}
