import { useSaveAction } from "@/hooks/use-save-action";
import { useMemo } from "react";
import { useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useFactoryPayrollMutations } from "./useFactoryPayrollMutations";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";
import { saveErrorToast } from "@/lib/saveErrorToast";

/**
 * State, queries, mutations and derived values for the Factory payroll tab.
 * Extracted so the tab component is layout plus dialogs, each of which reads
 * what it needs from one typed object rather than a long props list.
 */
function payrollTotals(payrolls: ReturnType<typeof useFactoryPayrollMutations>["hs"]["payrolls"]) {
  const all = payrolls || [];
  const uniqueWorkers = new Set(all.map((p) => p.workerId)).size;
  const pending = all.filter((p) => p.status !== "PAID").reduce((s, p) => s + parseFloat(p.netSalary || "0"), 0);
  const paid = all.filter((p) => p.status === "PAID").reduce((s, p) => s + parseFloat(p.netSalary || "0"), 0);
  return { uniqueWorkers, pending, paid };
}

export default function useFactoryPayroll() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const factoryPayrollMutations = useFactoryPayrollMutations();
  const { hs, markPaidMutation, bulkMarkPaidMutation, deleteMutation, undoMutation, batchDeleteMutation } =
    factoryPayrollMutations;

  const repairMutation = useMutation({
    mutationFn: async () => {
      if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");
      const res = await apiRequest("POST", "/api/factory/repair-orphaned-vouchers", {});
      const data = await res.json();
      return data as { deletedPayrollVouchers: number; deletedAdvanceVouchers: number; total: number; message: string };
    },
    onSuccess: (data) => {
      hs.setRepairResult(data);
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      void queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path] });
      hs.toast({
        title: t("factory-payroll.ledgerRepaired"),
        description: t("factory-payroll.orphanedVouchersRemoved", {
          count: Number(data.total),
          total: String(data.total),
        }),
      });
    },
    onError: saveErrorToast(hs.toast, { title: t("factory-payroll.repairFailed") }),
  });

  const fixAcctMutation = useSaveAction({
    mutationFn: async ({ id, cashId }: { id: number; cashId: string }) => {
      if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");
      const res = await apiRequest("PATCH", `/api/factory/payrolls/${id}/fix-accounting`, {
        cashAccountId: parseInt(cashId),
      });
      const data = await res.json();
      return data;
    },
    invalidate: [["/api/factory/payrolls"]],
    success: {
      title: t("factory-payroll.accountingEntryGenerated"),
      description: t("factory-payroll.thePaymentVoucherHas"),
    },
    onSaved: () => {
      hs.setFixAcctOpen(false);
      hs.setFixAcctTargetId(null);
      hs.setFixAcctCashId("");
    },
    errorTitle: t("factory-payroll.fixFailed"),
  });

  const printSummaryPDF = async () => {
    try {
      const body = { payrollIds: hs.paidPayrollIds };
      const res = await apiRequest("POST", "/api/factory/payrolls/payment-summary-pdf", body);
      window.open(URL.createObjectURL(await res.blob()), "_blank");
    } catch (error) {
      const description = error instanceof Error ? error.message : undefined;
      hs.toast({ title: t("factory-payroll.pdfFailed"), description, variant: "destructive" });
    }
  };

  const stats = useMemo(() => payrollTotals(hs.payrolls), [hs.payrolls]);

  const activeGroups = hs.payrollGroups.filter((g) => g.records.some((p) => p.status !== "PAID"));
  const completedGroups = hs.payrollGroups.filter((g) => g.records.every((p) => p.status === "PAID"));

  return {
    canChangeExistingRecords: hs.recordChanges.allowed,
    canCreate: hs.recordChanges.canCreate,
    changeDisabledReason: hs.recordChanges.reason,
    formatDisplayDate: hs.formatDisplayDate,
    toast: hs.toast,
    runOpen: hs.runOpen,
    setRunOpen: hs.setRunOpen,
    payOpen: hs.payOpen,
    setPayOpen: hs.setPayOpen,
    payTargetId: hs.payTargetId,
    setPayTargetId: hs.setPayTargetId,
    payCashAccountId: hs.payCashAccountId,
    setPayCashAccountId: hs.setPayCashAccountId,
    payPaymentDate: hs.payPaymentDate,
    setPayPaymentDate: hs.setPayPaymentDate,
    selectedIds: hs.selectedIds,
    setSelectedIds: hs.setSelectedIds,
    bulkPayOpen: hs.bulkPayOpen,
    setBulkPayOpen: hs.setBulkPayOpen,
    bulkCashAccountId: hs.bulkCashAccountId,
    setBulkCashAccountId: hs.setBulkCashAccountId,
    bulkPaymentDate: hs.bulkPaymentDate,
    setBulkPaymentDate: hs.setBulkPaymentDate,
    deleteTargetId: hs.deleteTargetId,
    setDeleteTargetId: hs.setDeleteTargetId,
    undoTargetId: hs.undoTargetId,
    setUndoTargetId: hs.setUndoTargetId,
    deleteBatchGroup: hs.deleteBatchGroup,
    setDeleteBatchGroup: hs.setDeleteBatchGroup,
    showCompletedBatches: hs.showCompletedBatches,
    setShowCompletedBatches: hs.setShowCompletedBatches,
    projectionPeriod: hs.projectionPeriod,
    setProjectionPeriod: hs.setProjectionPeriod,
    repairOpen: hs.repairOpen,
    setRepairOpen: hs.setRepairOpen,
    repairResult: hs.repairResult,
    setRepairResult: hs.setRepairResult,
    fixAcctOpen: hs.fixAcctOpen,
    setFixAcctOpen: hs.setFixAcctOpen,
    fixAcctTargetId: hs.fixAcctTargetId,
    setFixAcctTargetId: hs.setFixAcctTargetId,
    fixAcctCashId: hs.fixAcctCashId,
    setFixAcctCashId: hs.setFixAcctCashId,
    expandedGroups: hs.expandedGroups,
    setExpandedGroups: hs.setExpandedGroups,
    paidPayrollIds: hs.paidPayrollIds,
    setPaidPayrollIds: hs.setPaidPayrollIds,
    printSummaryOpen: hs.printSummaryOpen,
    setPrintSummaryOpen: hs.setPrintSummaryOpen,
    _now: hs._now,
    _pad: hs._pad,
    _lastDayLocal: hs._lastDayLocal,
    _lastDayOfMonth: hs._lastDayOfMonth,
    _periodStartLocal: hs._periodStartLocal,
    runForm: hs.runForm,
    setRunForm: hs.setRunForm,
    previewOpen: hs.previewOpen,
    setPreviewOpen: hs.setPreviewOpen,
    previewRows: hs.previewRows,
    setPreviewRows: hs.setPreviewRows,
    advanceOverrides: hs.advanceOverrides,
    setAdvanceOverrides: hs.setAdvanceOverrides,
    transportOverrides: hs.transportOverrides,
    setTransportOverrides: hs.setTransportOverrides,
    expandedAdvanceWorkers: hs.expandedAdvanceWorkers,
    setExpandedAdvanceWorkers: hs.setExpandedAdvanceWorkers,
    attendanceDetail: hs.attendanceDetail,
    setAttendanceDetail: hs.setAttendanceDetail,
    currentUser: hs.currentUser,
    isDeveloper: hs.isDeveloper,
    payrolls: hs.payrolls,
    isLoading: hs.isLoading,
    workers: hs.workers,
    cashAccounts: hs.cashAccounts,
    activeWorkers: hs.activeWorkers,
    projDates: hs.projDates,
    projectionFetching: hs.projectionFetching,
    projectionTotal: hs.projectionTotal,
    payrollGroups: hs.payrollGroups,
    toggleGroup: hs.toggleGroup,
    previewMutation: hs.previewMutation,
    generateMutation: hs.generateMutation,
    markPaidMutation,
    bulkMarkPaidMutation,
    deleteMutation,
    undoMutation,
    batchDeleteMutation,
    repairMutation,
    fixAcctMutation,
    printSummaryPDF,
    stats,
    activeGroups,
    completedGroups,
  };
}

export type FactoryPayrollState = ReturnType<typeof useFactoryPayroll>;
