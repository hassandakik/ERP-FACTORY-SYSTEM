// Extracted from ./useFactoryPayroll.tsx: state, queries and mutations for useFactoryPayroll.
import { useMemo, type Dispatch, type SetStateAction } from "react";
import { useMutation } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { apiRequest } from "@/lib/queryClient";
import type { PayrollGroup, PreviewWorkerRow } from "./types";
import { generatePayrollBody } from "./generatePayrollBody";
import { useFactoryPayrollState } from "./useFactoryPayrollState";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";
import { saveErrorToast } from "@/lib/saveErrorToast";

type PayrollRecord = PayrollGroup["records"][number];

function groupPayrollsByPeriod(payrolls: PayrollRecord[] | undefined): PayrollGroup[] {
  const map = new Map<string, PayrollGroup>();
  for (const p of payrolls || []) {
    const key = `${p.periodStart}|${p.periodEnd}`;
    let group = map.get(key);
    if (!group) {
      group = { key, periodStart: p.periodStart, periodEnd: p.periodEnd, records: [] };
      map.set(key, group);
    }
    group.records.push(p);
  }
  return Array.from(map.values());
}

export function useFactoryPayrollDataModel() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const factoryPayrollState = useFactoryPayrollState();
  const {
    formatDisplayDate,
    toast,
    recordChanges,
    runOpen,
    setRunOpen,
    payOpen,
    setPayOpen,
    payTargetId,
    setPayTargetId,
    payCashAccountId,
    setPayCashAccountId,
    payPaymentDate,
    setPayPaymentDate,
    selectedIds,
    setSelectedIds,
    bulkPayOpen,
    setBulkPayOpen,
    bulkCashAccountId,
    setBulkCashAccountId,
    bulkPaymentDate,
    setBulkPaymentDate,
    deleteTargetId,
    setDeleteTargetId,
    undoTargetId,
    setUndoTargetId,
    deleteBatchGroup,
    setDeleteBatchGroup,
    showCompletedBatches,
    setShowCompletedBatches,
    projectionPeriod,
    setProjectionPeriod,
    repairOpen,
    setRepairOpen,
    repairResult,
    setRepairResult,
    fixAcctOpen,
    setFixAcctOpen,
    fixAcctTargetId,
    setFixAcctTargetId,
    fixAcctCashId,
    setFixAcctCashId,
    expandedGroups,
    setExpandedGroups,
    paidPayrollIds,
    setPaidPayrollIds,
    printSummaryOpen,
    setPrintSummaryOpen,
    _now,
    _pad,
    _lastDayLocal,
    _lastDayOfMonth,
    _periodStartLocal,
    runForm,
    setRunForm,
    previewOpen,
    setPreviewOpen,
    previewRows,
    setPreviewRows,
    advanceOverrides,
    setAdvanceOverrides,
    transportOverrides,
    setTransportOverrides,
    expandedAdvanceWorkers,
    setExpandedAdvanceWorkers,
    attendanceDetail,
    setAttendanceDetail,
    currentUser,
    isDeveloper,
    payrolls,
    isLoading,
    workers,
    cashAccounts,
    activeWorkers,
    projDates,
    projectionTotal,
    projectionFetching,
  } = factoryPayrollState;

  // Group payrolls by period
  const payrollGroups = useMemo((): PayrollGroup[] => groupPayrollsByPeriod(payrolls), [payrolls]);

  const toggleGroup = createToggleGroup({ setExpandedGroups });

  const previewMutation = useMutation({
    mutationFn: async () => {
      const body: {
        periodStart: string;
        periodEnd: string;
        bonusPerWorker: string;
        workerIds?: number[];
        daysCount?: string;
        useApprovedMachineHours?: boolean;
      } = {
        periodStart: runForm.periodStart,
        periodEnd: runForm.periodEnd,
        bonusPerWorker: runForm.bonusPerWorker,
      };
      if (!runForm.targetAll) body.workerIds = runForm.pickedWorkerIds;
      if (runForm.daysCount) body.daysCount = runForm.daysCount;
      if (runForm.useApprovedMachineHours) body.useApprovedMachineHours = true;
      const res = await apiRequest("POST", "/api/factory/payrolls/preview", body);
      const data = await res.json();
      return data as PreviewWorkerRow[];
    },
    onSuccess: (data) => {
      setPreviewRows(data);
      // Initialize overrides: default to full advance balance for each worker
      const overrides: Record<number, string> = {};
      const tOverrides: Record<number, string> = {};
      for (const row of data) {
        overrides[row.id] = row.totalAdvanceBalance.toFixed(2);
        tOverrides[row.id] = row.transportMonthly.toFixed(2);
      }
      setAdvanceOverrides(overrides);
      setTransportOverrides(tOverrides);
      setExpandedAdvanceWorkers(new Set());
      setPreviewOpen(true);
    },
    onError: saveErrorToast(toast, { title: t("factory-payroll.previewFailed") }),
  });

  const generateMutation = useSaveAction({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const body = generatePayrollBody(factoryPayrollState, t("factory-payroll.previewTheMachinePayroll"));
      const res = await apiRequest("POST", "/api/factory/payrolls/generate-bulk", body);
      const data = await res.json();
      return data;
    },
    invalidate: [
      ["/api/factory/payrolls"],
      ["/api/factory/advances"],
      ["/api/factory/advances/unvouchered"],
      [API.factory.workers.path],
    ],
    success: (data) => ({
      title: t("factory-payroll.payrollGenerated"),
      description: t("factory-payroll.recordsCreated", { created: String(data.created) }),
    }),
    onSaved: () => {
      setRunOpen(false);
      setPreviewOpen(false);
      // Auto-expand the new group
      const key = `${runForm.periodStart}|${runForm.periodEnd}`;
      setExpandedGroups((prev) => new Set([...prev, key]));
    },
    errorTitle: t("factory-payroll.generationFailed"),
  });

  return {
    formatDisplayDate,
    toast,
    recordChanges,
    runOpen,
    setRunOpen,
    payOpen,
    setPayOpen,
    payTargetId,
    setPayTargetId,
    payCashAccountId,
    setPayCashAccountId,
    payPaymentDate,
    setPayPaymentDate,
    selectedIds,
    setSelectedIds,
    bulkPayOpen,
    setBulkPayOpen,
    bulkCashAccountId,
    setBulkCashAccountId,
    bulkPaymentDate,
    setBulkPaymentDate,
    deleteTargetId,
    setDeleteTargetId,
    undoTargetId,
    setUndoTargetId,
    deleteBatchGroup,
    setDeleteBatchGroup,
    showCompletedBatches,
    setShowCompletedBatches,
    projectionPeriod,
    setProjectionPeriod,
    repairOpen,
    setRepairOpen,
    repairResult,
    setRepairResult,
    fixAcctOpen,
    setFixAcctOpen,
    fixAcctTargetId,
    setFixAcctTargetId,
    fixAcctCashId,
    setFixAcctCashId,
    expandedGroups,
    setExpandedGroups,
    paidPayrollIds,
    setPaidPayrollIds,
    printSummaryOpen,
    setPrintSummaryOpen,
    _now,
    _pad,
    _lastDayLocal,
    _lastDayOfMonth,
    _periodStartLocal,
    runForm,
    setRunForm,
    previewOpen,
    setPreviewOpen,
    previewRows,
    setPreviewRows,
    advanceOverrides,
    setAdvanceOverrides,
    transportOverrides,
    setTransportOverrides,
    expandedAdvanceWorkers,
    setExpandedAdvanceWorkers,
    attendanceDetail,
    setAttendanceDetail,
    currentUser,
    isDeveloper,
    payrolls,
    isLoading,
    workers,
    cashAccounts,
    activeWorkers,
    projDates,
    projectionTotal,
    projectionFetching,
    payrollGroups,
    toggleGroup,
    previewMutation,
    generateMutation,
  };
}

function createToggleGroup({ setExpandedGroups }: { setExpandedGroups: Dispatch<SetStateAction<Set<string>>> }) {
  return (key: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
}
