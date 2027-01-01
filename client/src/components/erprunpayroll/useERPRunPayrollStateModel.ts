// Extracted from ./useERPRunPayrollModel.ts: state, queries and mutations for useERPRunPayrollModel.
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { currentEmployeeSalaryUsd } from "@shared/nativeEmployeeSalary";
import { useZmwVoucherRate } from "@/hooks/useZmwVoucherRate";
import { searchAny } from "@shared/searchNormalization";
import { useMemo } from "react";
import { apiRequest } from "@/lib/queryClient";
import type { Employee, PreviewItem } from "./types";
import {
  advanceBalancesByEmployee,
  buildPayrollPreviewItems,
  pendingDeductionTotalsByEmployee,
  withPreviewDeduction,
  workerGroupMemberships,
} from "./erpRunPayrollPreviewItems";
import { useERPRunPayrollWorkflowState } from "./useERPRunPayrollWorkflowState";
import { payrollText } from "@/i18n/catalog/payroll";
import { saveErrorToast } from "@/lib/saveErrorToast";
import { refreshLists } from "@/lib/refreshGroups";

export function useERPRunPayrollStateModel() {
  const erpRunPayrollWorkflowState = useERPRunPayrollWorkflowState();
  const {
    toast,
    recordChanges,
    formatAmount,
    selectedCompany,
    activeTab,
    setActiveTab,
    searchQuery,
    setSearchQuery,
    expandedGroups,
    setExpandedGroups,
    selectedWorkers,
    setSelectedWorkers,
    step,
    setStep,
    previewItems,
    setPreviewItems,
    previewDate,
    setPreviewDate,
    previewNotes,
    setPreviewNotes,
    payDialogRun,
    setPayDialogRun,
    payAccountId,
    setPayAccountId,
    deleteRunId,
    setDeleteRunId,
    undoRunId,
    setUndoRunId,
    isDeveloper,
    allEmployees,
    empLoading,
    workerGroupsRaw,
    groupsLoading,
    ledgerAccounts,
    salaryAdvances,
    workerDeductionsRaw,
    payrollRuns,
    runsLoading,
  } = erpRunPayrollWorkflowState;

  const salaryFx = useZmwVoucherRate(previewDate);
  const cashAccounts = useMemo(() => ledgerAccounts.filter((a) => a.accountType === "Cash"), [ledgerAccounts]);
  const workers = useMemo(
    () =>
      (allEmployees || [])
        .filter((e) => e.employeeType === "Worker" && e.active)
        .map((e) => ({ ...e, monthlySalary: currentEmployeeSalaryUsd(e, salaryFx.rate) })),
    [allEmployees, salaryFx.rate]
  );
  const workerGroups = useMemo(
    () =>
      workerGroupsRaw.filter((g) => {
        const t = g.groupType || g.group_type;
        return !t || t === "Worker";
      }),
    [workerGroupsRaw]
  );

  const advanceBalanceByEmployee = useMemo(() => advanceBalancesByEmployee(salaryAdvances), [salaryAdvances]);
  const pendingDeductionsByEmployee = useMemo(
    () => pendingDeductionTotalsByEmployee(workerDeductionsRaw),
    [workerDeductionsRaw]
  );
  const workerMemberships = useMemo(() => workerGroupMemberships(workerGroups), [workerGroups]);

  const ungroupedWorkers = useMemo(
    () => workers.filter((w) => !workerMemberships[w.id]?.length),
    [workers, workerMemberships]
  );

  const filtered = useMemo(() => {
    if (!searchQuery.trim()) return new Set(workers.map((w) => w.id));
    return new Set(
      workers
        .filter((w) => searchAny(searchQuery, `${w.firstName} ${w.lastName}`, w.code, w.department))
        .map((w) => w.id)
    );
  }, [workers, searchQuery]);

  const workerById = useMemo(() => {
    const map: Record<number, Employee> = {};
    for (const w of workers) map[w.id] = w;
    return map;
  }, [workers]);

  // ── Helpers ───────────────────────────────────────────────────────────────
  function toggleGroup(key: number | string) {
    setExpandedGroups((p) => ({ ...p, [key]: !(p[key] ?? true) }));
  }
  function toggleWorker(id: number) {
    setSelectedWorkers((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }
  function toggleGroupSelection(memberIds: number[]) {
    const visible = memberIds.filter((id) => filtered.has(id));
    const allSel = visible.every((id) => selectedWorkers.has(id));
    setSelectedWorkers((p) => {
      const n = new Set(p);
      if (allSel) visible.forEach((id) => n.delete(id));
      else visible.forEach((id) => n.add(id));
      return n;
    });
  }

  function enterPreview() {
    if (workers.some((w) => selectedWorkers.has(w.id) && w.monthlySalaryZmw != null) && salaryFx.rate == null) {
      toast({
        title: payrollText("payroll.rateRequired"),
        description: payrollText("payroll.anApprovedUsdZmw"),
        variant: "destructive",
      });
      return;
    }
    const items = buildPayrollPreviewItems({
      selectedWorkers,
      workerById,
      advanceBalanceByEmployee,
      pendingDeductionsByEmployee,
      salaryRate: salaryFx.rate,
      workerGroups,
      ungroupedWorkers,
    });
    setPreviewItems(items);
    setPreviewNotes("");
    setStep(2);
  }

  function updateDeduction(idx: number, val: string) {
    setPreviewItems((prev) => prev.map((it, i) => (i !== idx ? it : withPreviewDeduction(it, val))));
  }

  // ── Mutations ─────────────────────────────────────────────────────────────
  const saveDraftMutation = useRecordChangeMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/payroll/runs", {
        date: previewDate,
        notes: previewNotes || undefined,
        items: previewItems.map((it) => draftPayrollItem(it)),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || payrollText("payroll.failedToSaveDraft"));
      return data;
    },
    onSuccess: () => {
      refreshLists([["/api/payroll/runs"]]);
      toast({ title: payrollText("payroll.draftSaved"), description: payrollText("payroll.payrollSavedAsDraft") });
      setStep(1);
      setSelectedWorkers(new Set());
      setPreviewItems([]);
      setActiveTab("history");
    },
    onError: saveErrorToast(toast, { title: payrollText("payroll.saveFailed") }),
  });

  return {
    toast,
    recordChanges,
    formatAmount,
    selectedCompany,
    activeTab,
    setActiveTab,
    searchQuery,
    setSearchQuery,
    expandedGroups,
    selectedWorkers,
    setSelectedWorkers,
    step,
    setStep,
    previewItems,
    setPreviewItems,
    previewDate,
    setPreviewDate,
    previewNotes,
    setPreviewNotes,
    payDialogRun,
    setPayDialogRun,
    payAccountId,
    setPayAccountId,
    deleteRunId,
    setDeleteRunId,
    undoRunId,
    setUndoRunId,
    isDeveloper,
    empLoading,
    groupsLoading,
    payrollRuns,
    runsLoading,
    cashAccounts,
    workers,
    workerGroups,
    advanceBalanceByEmployee,
    ungroupedWorkers,
    filtered,
    workerById,
    toggleGroup,
    toggleWorker,
    toggleGroupSelection,
    enterPreview,
    updateDeduction,
    saveDraftMutation,
  };
}

function draftPayrollItem(it: PreviewItem): {
  employeeId: number;
  employeeName: string;
  groupName: string;
  baseSalary: string;
  deduction: string;
  payrollDeduction: string;
  netPay: string;
} {
  return {
    employeeId: it.employeeId,
    employeeName: it.employeeName,
    groupName: it.groupName,
    baseSalary: it.baseSalary.toFixed(2),
    deduction: it.deduction.toFixed(2),
    payrollDeduction: it.pendingDeductions.toFixed(2),
    netPay: it.netPay.toFixed(2),
  };
}
