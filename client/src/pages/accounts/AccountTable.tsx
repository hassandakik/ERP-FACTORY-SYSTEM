import { ErpListTable } from "@/erp-core";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AccountTableSection1 } from "./AccountTableSection1";
import { useAccountTablePart1, type AccountTableProps } from "./useAccountTablePart1";
import { AccountTableStep1 } from "./AccountTableStep1";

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
}: AccountTableProps) {
  const step1Result = useAccountTablePart1(
    arranging,
    canArrange,
    isSavingOrder,
    onSwap,
    displayLayout,
    filteredAccounts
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
  } = step1Result;

  return (
    <div className="space-y-3">
      <AccountTableSection1
        canArrange={canArrange}
        arranging={arranging}
        isSavingOrder={isSavingOrder}
        onArrangeChange={onArrangeChange}
        showZeroBalances={showZeroBalances}
        setShowZeroBalances={setShowZeroBalances}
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
          <TableBody>
            {parents.map((account) => {
              return AccountTableStep1(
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
                <TableCell colSpan={hideBalances ? 1 : 2} className="text-center py-12 text-muted-foreground text-sm">
                  No accounts found.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </ErpListTable>
      </div>
    </div>
  );
}
