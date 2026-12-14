import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
// Extracted from ./Daybook.tsx: state, queries and handlers for Daybook.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { invalidateCompanyApiFamily } from "@/lib/frontendDataArchitecture";
import { exportDaybookDetail, exportDaybookSummary } from "./exportDaybook";
import { isGoldenCoastProgrammeVoucher, isVoucherMutationBlocked } from "@/lib/migratedVoucherGuard";
import type { EditVoucherForm, Voucher, DaybookUser } from "./types";
import {
  openDaybookVoucherEditor,
  useDaybookDeleteMutation,
  useDaybookLinkedVoucherIds,
} from "./useDaybookIntercompany";
import { useDaybookRows } from "./useDaybookRows";
import { API } from "@/lib/api/endpoints";

export function useDaybookModel({ user }: { user: { user?: DaybookUser | null }["user"] }) {
  const daybookRows = useDaybookRows(user);
  const {
    f,
    accountNameCache,
    voucherPageResponse,
    isLoading,
    refetchVouchers,
    loadAllVouchers,
    daybookErrorMessage,
    overviewStats,
    visibleRows,
  } = daybookRows;
  const displayedRows = useMemo(() => visibleRows.slice(0, f.daybookRowLimit), [visibleRows, f.daybookRowLimit]);
  const linkedVoucherIds = useDaybookLinkedVoucherIds(f.selectedCompany?.id, displayedRows);

  const [retailPurchase, setRetailPurchase] = useState<{ id: number; companyId: number } | null>(null);
  const [retailTransfer, setRetailTransfer] = useState<{
    id: number;
    companyId: number;
    editing: boolean;
    canEdit: boolean;
  } | null>(null);
  const canEditTransfer = f.recordChanges.allowed && ["Admin", "Owner", "Developer"].includes(user?.role ?? "");
  const openRetailTransfer = (v: Voucher, editing: boolean) => {
    if (!v.retailTransferId || !f.selectedCompany?.id) return;
    setRetailTransfer({ id: v.retailTransferId, companyId: f.selectedCompany.id, editing, canEdit: canEditTransfer });
  };
  const canEdit = (v: Voucher) =>
    !v.retailPurchaseId &&
    (!v.retailTransferId || canEditTransfer) &&
    f.recordChanges.allowed &&
    v.voucherType !== "Purchase" &&
    !hasRolePermission(user?.role, "pos.terminal") &&
    !isGoldenCoastProgrammeVoucher(v) &&
    !isVoucherMutationBlocked(v);
  const canDelete = () =>
    f.recordChanges.allowed && !!(hasRolePermission(user?.role, "system.admin") || user?.canDeleteRecords);
  const handleView = (v: Voucher) => {
    if (v.retailPurchaseId && f.selectedCompany?.id) {
      setRetailPurchase({ id: v.retailPurchaseId, companyId: f.selectedCompany.id });
      return;
    }
    if (v.retailTransferId) return openRetailTransfer(v, false);
    f.setSelectedVoucher(v);
    f.setViewProfitFilter("all");
    f.setViewDialogOpen(true);
  };
  const handleEdit = (v: Voucher) => {
    if (v.retailPurchaseId) return handleView(v);
    if (v.retailTransferId) return openRetailTransfer(v, true);
    openDaybookVoucherEditor(v, { vouchersBase: f.vouchersBase, navigate: f.navigate, toast: f.toast });
  };

  const deleteMutation = useDaybookDeleteMutation({
    recordChanges: f.recordChanges,
    voucherToDelete: f.voucherToDelete,
    companyId: f.selectedCompany?.id,
    refreshBalances: f.refreshBalances,
    toast: f.toast,
    setDeleteDialogOpen: f.setDeleteDialogOpen,
  });

  const editMutation = useMutation({
    mutationFn: async ({ id, updates }: { id: number; updates: EditVoucherForm }) => {
      if (!f.recordChanges.allowed) throw new Error(f.recordChanges.reason ?? "");
      return apiRequest("PATCH", `/api/vouchers/${id}`, updates);
    },
    onSuccess: () => {
      void invalidateCompanyApiFamily(queryClient, API.vouchers.root.path, f.selectedCompany?.id);
      f.refreshBalances();
      f.toast({ title: "Updated", description: "Voucher updated" });
      f.setEditDialogOpen(false);
    },
  });

  const { handleExportToExcel, handleExportDetailedToExcel, runDaybookExport } = useDaybookExports(f, loadAllVouchers);

  return {
    retailPurchase: retailPurchase?.companyId === f.selectedCompany?.id ? retailPurchase : null,
    closeRetailPurchase: () => setRetailPurchase(null),
    retailTransfer: retailTransfer?.companyId === f.selectedCompany?.id ? retailTransfer : null,
    closeRetailTransfer: () => setRetailTransfer(null),
    recordChanges: f.recordChanges,
    routineAccountingViewFiltered: f.routineAccountingViewFiltered,
    vouchersBase: f.vouchersBase,
    formatDisplayDate: f.formatDisplayDate,
    formatDisplayTime: f.formatDisplayTime,
    formatAmount: f.formatAmount,
    formatTransactionAmount: f.formatTransactionAmount,
    navigate: f.navigate,
    hideAmounts: f.hideAmounts,
    activeDaybookTab: f.activeDaybookTab,
    setActiveDaybookTab: f.setActiveDaybookTab,
    isExportingReport: f.isExportingReport,
    periodFilter: f.periodFilter,
    filters: f.filters,
    headerFilterQuery: f.headerFilterQuery,
    setHeaderFilterQuery: f.setHeaderFilterQuery,
    voucherPage: f.voucherPage,
    setVoucherPage: f.setVoucherPage,
    setPeriodFilter: f.setPeriodFilter,
    setFilters: f.setFilters,
    resetDaybookFilters: f.resetDaybookFilters,
    hasActiveDaybookFilters: f.hasActiveDaybookFilters,
    shiftDay: f.shiftDay,
    viewDialogOpen: f.viewDialogOpen,
    setViewDialogOpen: f.setViewDialogOpen,
    selectedVoucher: f.selectedVoucher,
    selectedDialogRow: f.selectedDialogRow,
    setSelectedDialogRow: f.setSelectedDialogRow,
    viewProfitFilter: f.viewProfitFilter,
    setViewProfitFilter: f.setViewProfitFilter,
    editDialogOpen: f.editDialogOpen,
    setEditDialogOpen: f.setEditDialogOpen,
    voucherToEdit: f.voucherToEdit,
    deleteDialogOpen: f.deleteDialogOpen,
    setDeleteDialogOpen: f.setDeleteDialogOpen,
    voucherToDelete: f.voucherToDelete,
    setVoucherToDelete: f.setVoucherToDelete,
    selectedRowId: f.selectedRowId,
    setSelectedRowId: f.setSelectedRowId,
    hiddenRowIds: f.hiddenRowIds,
    setHiddenRowIds: f.setHiddenRowIds,
    showHidden: f.showHidden,
    setShowHidden: f.setShowHidden,
    DAYBOOK_PAGE_SIZE: f.DAYBOOK_PAGE_SIZE,
    VOUCHER_PAGE_SIZE: f.VOUCHER_PAGE_SIZE,
    daybookRowLimit: f.daybookRowLimit,
    setDaybookRowLimit: f.setDaybookRowLimit,
    viewMode: f.viewMode,
    setViewMode: f.setViewMode,
    expandedVoucherId: f.expandedVoucherId,
    setExpandedVoucherId: f.setExpandedVoucherId,
    expandedCondensedGroups: f.expandedCondensedGroups,
    setExpandedCondensedGroups: f.setExpandedCondensedGroups,
    ledgerAccounts: f.ledgerAccounts,
    bankAccounts: f.bankAccounts,
    suppliers: f.suppliers,
    employees: f.employees,
    fixedAssets: f.fixedAssets,
    purchaseOrderData: f.purchaseOrderData,
    poSupplierBalance: f.poSupplierBalance,
    viewEntriesLoading: f.viewEntriesLoading,
    viewVoucherEntries: f.viewVoucherEntries,
    expandedLoading: f.expandedLoading,
    expandedEntries: f.expandedEntries,
    isStockTransferVoucher: f.isStockTransferVoucher,
    voucherRevisions: f.voucherRevisions,
    revisionsLoading: f.revisionsLoading,
    revisionsError: f.revisionsError,
    revisionsErrorDetail: f.revisionsErrorDetail,
    retryVoucherRevisions: f.retryVoucherRevisions,
    cashAccountBalance: f.cashAccountBalance,
    entryBalances: f.entryBalances,
    entriesLoading: f.entriesLoading,
    editForm: f.editForm,
    editFields: f.editFields,
    editAppend: f.editAppend,
    editRemove: f.editRemove,
    accountNameCache,
    voucherPageResponse,
    daybookQueryUrl: daybookRows.queryUrl,
    isLoading,
    refetchVouchers,
    daybookErrorMessage,
    overviewStats,
    visibleRows,
    displayedRows,
    linkedVoucherIds,
    canEdit,
    canDelete,
    handleView,
    handleEdit,
    deleteMutation,
    editMutation,
    handleExportToExcel,
    handleExportDetailedToExcel,
    runDaybookExport,
  };
}

export type DaybookModel = ReturnType<typeof useDaybookModel>;

type DaybookRowsModel = ReturnType<typeof useDaybookRows>;
function useDaybookExports(f: DaybookRowsModel["f"], loadAllVouchers: DaybookRowsModel["loadAllVouchers"]) {
  const projection = useUsdReportProjection();
  const handleExportToExcel = async () => {
    await exportDaybookSummary(await loadAllVouchers(), {
      operationalFiltered: f.routineAccountingViewFiltered,
      formatDisplayDate: f.formatDisplayDate,
      projection,
    });
  };
  const handleExportDetailedToExcel = async () => {
    const detailRows = await exportDaybookDetail(await loadAllVouchers(), {
      operationalFiltered: f.routineAccountingViewFiltered,
      formatDisplayDate: f.formatDisplayDate,
      projection,
    });
    f.toast({ title: "Export complete", description: `${detailRows.length} detail rows exported.` });
  };

  const runDaybookExport = async (exportAction: () => Promise<void>) => {
    if (f.isExportingReport) return;
    f.setIsExportingReport(true);
    try {
      await exportAction();
    } catch (error) {
      f.toast({
        title: "Export failed",
        description: error instanceof Error ? error.message : "Unable to export the Daybook.",
        variant: "destructive",
      });
    } finally {
      f.setIsExportingReport(false);
    }
  };
  return { handleExportToExcel, handleExportDetailedToExcel, runDaybookExport };
}
