// Extracted from ./DaybookModel.ts: Daybook filters, selection, dialog state and entry queries.
import { useEffect } from "react";
import type { DaybookUser } from "./types";
import { useDaybookFiltersState } from "./useDaybookFiltersState";
import { useDaybookVoucherDetails } from "./useDaybookVoucherDetails";

export function useDaybookFiltersModel({ user }: { user: { user: { user?: DaybookUser | null }["user"] }["user"] }) {
  const daybookFiltersState = useDaybookFiltersState(user);
  const {
    toast,
    selectedCompany,
    recordChanges,
    routineAccountingViewFiltered,
    vouchersBase,
    formatDisplayDate,
    formatDisplayTime,
    formatAmount,
    formatTransactionAmount,
    navigate,
    hideAmounts,
    activeDaybookTab,
    setActiveDaybookTab,
    isExportingReport,
    setIsExportingReport,
    periodFilter,
    filters,
    voucherPage,
    setVoucherPage,
    setPeriodFilter,
    setFilters,
    resetDaybookFilters,
    hasActiveDaybookFilters,
    viewDialogOpen,
    setViewDialogOpen,
    selectedVoucher,
    setSelectedVoucher,
    selectedDialogRow,
    setSelectedDialogRow,
    viewProfitFilter,
    setViewProfitFilter,
    deleteDialogOpen,
    setDeleteDialogOpen,
    voucherToDelete,
    setVoucherToDelete,
    selectedRowId,
    setSelectedRowId,
    hiddenRowIds,
    setHiddenRowIds,
    showHidden,
    setShowHidden,
    DAYBOOK_PAGE_SIZE,
    VOUCHER_PAGE_SIZE,
    daybookRowLimit,
    setDaybookRowLimit,
    viewMode,
    setViewMode,
    expandedVoucherId,
    setExpandedVoucherId,
    expandedCondensedGroups,
    setExpandedCondensedGroups,
    headerFilterQuery,
    setHeaderFilterQuery,
    ledgerAccounts,
    bankAccounts,
    employees,
    purchaseOrderData,
    setPurchaseOrderData,
    poSupplierBalance,
    setPoSupplierBalance,
    balanceRefreshKey,
    setBalanceRefreshKey,
  } = daybookFiltersState;
  const daybookVoucherDetails = useDaybookVoucherDetails({
    setBalanceRefreshKey,
    purchaseOrderData,
    setPoSupplierBalance,
    balanceRefreshKey,
    selectedVoucher,
    selectedCompany,
    viewDialogOpen,
    expandedVoucherId,
    setPurchaseOrderData,
    setSelectedDialogRow,
  });
  const {
    refreshBalances,
    viewEntriesLoading,
    viewVoucherEntries,
    expandedLoading,
    expandedEntries,
    isStockTransferVoucher,
    voucherRevisions,
    revisionsLoading,
    revisionsError,
    revisionsErrorDetail,
    retryVoucherRevisions,
    cashAccountBalance,
    entryBalances,
  } = daybookVoucherDetails;
  useEffect(() => {
    if (selectedDialogRow !== null)
      document
        .querySelector(`[data-dialog-row="${selectedDialogRow}"]`)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedDialogRow]);

  useEffect(() => {
    if (!viewDialogOpen || !selectedVoucher) return;
    const salesItems = viewVoucherEntries.filter((e) => e.isStockItem || e.stockItemId);
    if (salesItems.length === 0) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (isEditingText(tag, e)) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedDialogRow((p) => (p === null ? 0 : Math.min(p + 1, salesItems.length - 1)));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedDialogRow((p) => (p === null ? salesItems.length - 1 : Math.max(p - 1, 0)));
      } else if (isAltS(e)) {
        e.preventDefault();
        const itemId = selectedDialogRow !== null ? salesItems[selectedDialogRow]?.stockItemId : null;
        if (itemId) {
          navigate(`/stock-query/${itemId}?from=daybook`);
          setViewDialogOpen(false);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [
    viewDialogOpen,
    selectedVoucher,
    viewVoucherEntries,
    navigate,
    selectedDialogRow,
    setViewDialogOpen,
    setSelectedDialogRow,
  ]);

  return {
    toast,
    selectedCompany,
    recordChanges,
    routineAccountingViewFiltered,
    vouchersBase,
    formatDisplayDate,
    formatDisplayTime,
    formatAmount,
    formatTransactionAmount,
    navigate,
    hideAmounts,
    activeDaybookTab,
    setActiveDaybookTab,
    isExportingReport,
    setIsExportingReport,
    periodFilter,
    filters,
    voucherPage,
    setVoucherPage,
    setPeriodFilter,
    setFilters,
    resetDaybookFilters,
    hasActiveDaybookFilters,
    viewDialogOpen,
    setViewDialogOpen,
    selectedVoucher,
    setSelectedVoucher,
    selectedDialogRow,
    setSelectedDialogRow,
    viewProfitFilter,
    setViewProfitFilter,
    deleteDialogOpen,
    setDeleteDialogOpen,
    voucherToDelete,
    setVoucherToDelete,
    selectedRowId,
    setSelectedRowId,
    hiddenRowIds,
    setHiddenRowIds,
    showHidden,
    setShowHidden,
    DAYBOOK_PAGE_SIZE,
    VOUCHER_PAGE_SIZE,
    daybookRowLimit,
    setDaybookRowLimit,
    viewMode,
    setViewMode,
    expandedVoucherId,
    setExpandedVoucherId,
    expandedCondensedGroups,
    setExpandedCondensedGroups,
    headerFilterQuery,
    setHeaderFilterQuery,
    ledgerAccounts,
    bankAccounts,
    employees,
    purchaseOrderData,
    poSupplierBalance,
    refreshBalances,
    viewEntriesLoading,
    viewVoucherEntries,
    expandedLoading,
    expandedEntries,
    isStockTransferVoucher,
    voucherRevisions,
    revisionsLoading,
    revisionsError,
    revisionsErrorDetail,
    retryVoucherRevisions,
    cashAccountBalance,
    entryBalances,
  };
}

function isEditingText(tag: string, e: KeyboardEvent) {
  return tag === "input" || tag === "textarea" || (e.target as HTMLElement)?.isContentEditable;
}

function isAltS(e: KeyboardEvent) {
  return e.altKey && (e.key === "s" || e.key === "S");
}
