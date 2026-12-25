// Extracted from ./AdvancesTab.tsx to keep that module under the source-size cap.
import { useMemo } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus } from "lucide-react";
import { queryClient } from "@/lib/queryClient";
import type { AccountOption } from "./payrollTypes";
import { type DeductionFormData } from "./payrollSchemas";
import { calculateAdvanceStats } from "./advanceStats";
import { useAdvancesTabData } from "./useAdvancesTabData";
import { emptyWorkerDeduction } from "./AddWorkerDeductionDialog";

import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog, payrollText as t } from "@/i18n/catalog/payroll";
export interface AdvancesTabProps {
  cashAccounts?: AccountOption[];
}

export function useAdvancesTabState({ cashAccounts = [] }: AdvancesTabProps) {
  const tabData = useAdvancesTabData();
  const {
    appMode,
    recordChanges,
    canCreateAdvance,
    canReassignAdvance,
    modeApiRequest,
    selectedCompany,
    toast,
    formatDisplayDate,
    formatAmount,
    advanceDialogOpen,
    setAdvanceDialogOpen,
    deductionDialogOpen,
    setDeductionDialogOpen,
    selectedAdvance,
    setSelectedAdvance,
    reassignTarget,
    setReassignTarget,
    showPaid,
    setShowPaid,
    workerFilter,
    setWorkerFilter,
    statusFilter,
    setStatusFilter,
    addWorkerDeductionDialogOpen,
    setAddWorkerDeductionDialogOpen,
    workerStaff,
    salaryAdvances,
    advancesLoading,
    repayments,
    repaymentsLoading,
    workerDeductionsBase,
    workerDeductions,
    deductionsLoading,
    deductionsFailed,
    deductionsError,
    advanceForm,
    deductionForm,
    addWorkerDeductionForm,
    advanceMutation,
  } = tabData;

  const deleteAdvanceMutation = useDeleteAdvanceMutation(recordChanges, modeApiRequest, toast, selectedCompany);

  const deductionMutation = useMutation({
    mutationFn: async (data: DeductionFormData) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      if (!selectedAdvance) throw new Error("No advance selected");
      return await modeApiRequest("POST", `/api/salary-advances/${selectedAdvance.id}/deduction`, data);
    },
    onSuccess: () => {
      toast({ title: t("payroll.saved"), description: t("payroll.deductionRecorded") });
      void queryClient.invalidateQueries({ queryKey: ["/api/salary-advances", selectedCompany?.id] });
      void queryClient.invalidateQueries({ queryKey: ["/api/salary-advance-deductions", selectedCompany?.id] });
      setDeductionDialogOpen(false);
      deductionForm.reset();
      setSelectedAdvance(null);
    },
    onError: (error: Error) => {
      toast({ title: t("payroll.saveFailed"), description: error.message, variant: "destructive" });
    },
  });

  const workerDeductionsWorkerBase = appMode === "factory" ? API.factory.workers.path : "/api/payroll/workers";

  const addWorkerDeductionMutation = useMutation({
    mutationFn: async (data: { workerId: string; amount: string; reason: string; deductionDate: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return await modeApiRequest("POST", `${workerDeductionsWorkerBase}/${data.workerId}/deductions`, {
        amount: data.amount,
        reason: data.reason || null,
        deductionDate: data.deductionDate,
      });
    },
    onSuccess: () => {
      toast({ title: t("payroll.deductionAdded"), description: t("payroll.workerDeductionRecorded") });
      void queryClient.invalidateQueries({ queryKey: [workerDeductionsBase, selectedCompany?.id] });
      void queryClient.invalidateQueries({ queryKey: ["/api/payroll/employees-with-balances", selectedCompany?.id] });
      setAddWorkerDeductionDialogOpen(false);
      addWorkerDeductionForm.reset(emptyWorkerDeduction());
    },
    onError: (error: Error) => {
      toast({ title: t("payroll.saveFailed"), description: error.message, variant: "destructive" });
    },
  });

  const deleteWorkerDeductionMutation = useMutation({
    mutationFn: async ({ workerId, deductionId }: { workerId: number; deductionId: number }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return await modeApiRequest(
        "DELETE",
        `${workerDeductionsWorkerBase}/${workerId}/deductions/${deductionId}`,
        undefined
      );
    },
    onSuccess: () => {
      toast({ title: t("payroll.deleted"), description: t("payroll.workerDeduction") });
      void queryClient.invalidateQueries({ queryKey: [workerDeductionsBase, selectedCompany?.id] });
      void queryClient.invalidateQueries({ queryKey: ["/api/payroll/employees-with-balances", selectedCompany?.id] });
    },
    onError: (error: Error) => {
      toast({ title: t("payroll.deleteFailed"), description: error.message, variant: "destructive" });
    },
  });

  const stats = useMemo(() => calculateAdvanceStats(salaryAdvances), [salaryAdvances]);

  // Filtered list
  const filteredAdvances = useMemo(() => {
    return salaryAdvances.filter((a) => {
      const matchWorker = workerFilter === "all" || String(a.employeeId) === workerFilter;
      const matchStatus =
        statusFilter === "all" ||
        (statusFilter === "outstanding" && !a.fullyPaid) ||
        (statusFilter === "paid" && a.fullyPaid);
      return matchWorker && matchStatus;
    });
  }, [salaryAdvances, workerFilter, statusFilter]);

  const outstanding = filteredAdvances.filter((a) => !a.fullyPaid);
  const paid = filteredAdvances.filter((a) => a.fullyPaid);
  const advanceEditor = { advanceDialogOpen, advanceForm, advanceMutation };
  return {
    addWorkerDeductionDialogOpen,
    addWorkerDeductionForm,
    addWorkerDeductionMutation,
    ...advanceEditor,
    advancesLoading,
    canCreateAdvance,
    canReassignAdvance,
    cashAccounts,
    deductionDialogOpen,
    deductionForm,
    deductionMutation,
    deductionsLoading,
    deductionsFailed,
    deductionsError,
    deleteAdvanceMutation,
    deleteWorkerDeductionMutation,
    formatAmount,
    formatDisplayDate,
    modeApiRequest,
    outstanding,
    paid,
    reassignTarget,
    recordChanges,
    repayments,
    repaymentsLoading,
    selectedAdvance,
    selectedCompany,
    setAddWorkerDeductionDialogOpen,
    setAdvanceDialogOpen,
    setDeductionDialogOpen,
    setReassignTarget,
    setSelectedAdvance,
    setShowPaid,
    setStatusFilter,
    setWorkerFilter,
    showPaid,
    stats,
    statusFilter,
    workerDeductions,
    workerFilter,
    workerStaff,
  };
}

function useDeleteAdvanceMutation(
  recordChanges: import("../../hooks/useExistingRecordChangeAccess").ExistingRecordChangeAccess,
  modeApiRequest: import("../../lib/factoryApiHelpers").RequestDelegate,
  toast: ReturnType<typeof import("@/hooks/use-toast").useToast>["toast"],
  selectedCompany: import("../../contexts/useCompanySelectionState").Company | null
) {
  return useMutation({
    mutationFn: async (advanceId: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return await modeApiRequest("DELETE", `/api/salary-advances/${advanceId}`, undefined);
    },
    onSuccess: () => {
      toast({ title: t("payroll.deleted"), description: t("payroll.salaryAdvanceDeleted") });
      void queryClient.invalidateQueries({ queryKey: ["/api/salary-advances", selectedCompany?.id] });
    },
    onError: (error: Error) => {
      toast({ title: t("payroll.deleteFailed"), description: error.message, variant: "destructive" });
    },
  });
}

export function AdvancesTabSection({
  canCreateAdvance,
  setAdvanceDialogOpen,
  setStatusFilter,
  setWorkerFilter,
  statusFilter,
  workerFilter,
  workerStaff,
}: Pick<
  ReturnType<typeof useAdvancesTabState>,
  | "canCreateAdvance"
  | "setAdvanceDialogOpen"
  | "setStatusFilter"
  | "setWorkerFilter"
  | "statusFilter"
  | "workerFilter"
  | "workerStaff"
>) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <Select value={workerFilter} onValueChange={setWorkerFilter}>
        <SelectTrigger className="w-44" aria-label={t("payroll.worker")} data-testid="select-worker-filter">
          <SelectValue placeholder={t("payroll.allWorkers")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t("payroll.allWorkers")}</SelectItem>
          {workerStaff.map((w) => (
            <SelectItem key={w.id} value={String(w.id)}>
              {w.firstName} {w.lastName}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={statusFilter} onValueChange={setStatusFilter}>
        <SelectTrigger className="w-40" aria-label={t("payroll.status")} data-testid="select-status-filter">
          <SelectValue placeholder={t("payroll.allStatus")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t("payroll.allStatus")}</SelectItem>
          <SelectItem value="outstanding">{t("payroll.outstanding")}</SelectItem>
          <SelectItem value="paid">{t("payroll.fullyPaid")}</SelectItem>
        </SelectContent>
      </Select>

      {canCreateAdvance && (
        <div className="ms-auto flex gap-2">
          <Button onClick={() => setAdvanceDialogOpen(true)} data-testid="button-create-advance">
            <Plus className="me-2 h-4 w-4" />
            {t("payroll.addAdvance")}
          </Button>
        </div>
      )}
    </div>
  );
}
