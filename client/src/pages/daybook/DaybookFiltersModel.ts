// Extracted from ./DaybookModel.ts: Daybook filters, selection, dialog state and entry queries.
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { companyDataKey, frontendQueryPolicies } from "@/lib/frontendDataArchitecture";
import { format } from "date-fns";
import { createVoucherSchema } from "./types";
import type { EditVoucherForm, DaybookUser, VoucherEntry } from "./types";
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
    shiftDay,
    viewDialogOpen,
    setViewDialogOpen,
    selectedVoucher,
    setSelectedVoucher,
    selectedDialogRow,
    setSelectedDialogRow,
    viewProfitFilter,
    setViewProfitFilter,
    editDialogOpen,
    setEditDialogOpen,
    voucherToEdit,
    editFormInitialized,
    setEditFormInitialized,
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
    suppliers,
    employees,
    fixedAssets,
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

  const { data: voucherEntries = [], isLoading: entriesLoading } = useQuery<VoucherEntry[]>({
    queryKey: voucherToEdit
      ? companyDataKey(`/api/vouchers/${voucherToEdit.id}/entries`, selectedCompany?.id, "daybook-edit-entries")
      : [],
    enabled: !!voucherToEdit && editDialogOpen,
    ...frontendQueryPolicies.operational,
  });

  const editForm = useForm<EditVoucherForm>({
    resolver: zodResolver(createVoucherSchema),
    defaultValues: {
      voucherType: "Journal",
      voucherDate: format(new Date(), "yyyy-MM-dd"),
      description: "",
      optional: false,
      entries: [],
    },
  });
  const {
    fields: editFields,
    append: editAppend,
    remove: editRemove,
  } = useFieldArray({ control: editForm.control, name: "entries" });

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
    shiftDay,
    viewDialogOpen,
    setViewDialogOpen,
    selectedVoucher,
    setSelectedVoucher,
    selectedDialogRow,
    setSelectedDialogRow,
    viewProfitFilter,
    setViewProfitFilter,
    editDialogOpen,
    setEditDialogOpen,
    voucherToEdit,
    editFormInitialized,
    setEditFormInitialized,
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
    suppliers,
    employees,
    fixedAssets,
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
    voucherEntries,
    entriesLoading,
    editForm,
    editFields,
    editAppend,
    editRemove,
  };
}

function isEditingText(tag: string, e: KeyboardEvent) {
  return tag === "input" || tag === "textarea" || (e.target as HTMLElement)?.isContentEditable;
}

function isAltS(e: KeyboardEvent) {
  return e.altKey && (e.key === "s" || e.key === "S");
}
