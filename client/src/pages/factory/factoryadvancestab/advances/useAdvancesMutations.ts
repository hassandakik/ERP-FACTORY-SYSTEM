// Extracted from ./useAdvancesModel.tsx to keep that module under the source-size cap.
import { useSaveAction } from "@/hooks/use-save-action";
import { assertRecordChange } from "../utils";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useAdvancesDataModel, readAdvances } from "./useAdvancesDataModel";

import { toIsoLocalDate } from "@/lib/format/dates";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, factoryPayrollText } from "@/i18n/catalog/factory-payroll";
export function useAdvancesMutations({
  advances,
  bulkAmounts,
  bulkCashAccountId,
  bulkForm,
  bulkSelected,
  filterWorker,
  form,
  recordChanges,
  selectedIds,
  setAddOpen,
  setBulkAmounts,
  setBulkCashAccountId,
  setBulkForm,
  setBulkOpen,
  setBulkSelected,
  setDeleteTarget,
  setForm,
  setRepayAuditOpen,
  setReverseTarget,
  setSelectedIds,
  keyOf,
}: Pick<
  Awaited<ReturnType<typeof useAdvancesDataModel>>,
  | "advances"
  | "bulkAmounts"
  | "bulkCashAccountId"
  | "bulkForm"
  | "bulkSelected"
  | "filterWorker"
  | "form"
  | "recordChanges"
  | "repayAuditForm"
  | "selectedIds"
  | "setAddOpen"
  | "setBulkAmounts"
  | "setBulkCashAccountId"
  | "setBulkForm"
  | "setBulkOpen"
  | "setBulkSelected"
  | "setDeleteTarget"
  | "setForm"
  | "setRepayAuditOpen"
  | "setReverseTarget"
  | "setSelectedIds"
  | "keyOf"
>) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const repayAuditMutation = useSaveAction({
    mutationFn: async (form: ReturnType<typeof useAdvancesDataModel>["repayAuditForm"]) => {
      assertRecordChange(recordChanges);
      const res = await apiRequest("POST", "/api/factory/advances/post-repayment-vouchers", {
        cashAccountId: parseInt(form.cashAccountId),
        repaymentDate: form.repaymentDate,
      });
      return res.json();
    },
    invalidate: [["/api/factory/advances"], ["/api/factory/advances/repayment-audit"]],
    success: (data) => ({ title: t("factory-payroll.repaymentEntriesPosted"), description: data.message }),
    onSaved: () => setRepayAuditOpen(false),
    errorTitle: t("factory-payroll.saveFailed"),
  });

  const [reconcileOpen, setReconcileOpen] = useState(false);

  interface ReconcileChange {
    advanceId: number;
    workerName: string;
    advanceDate: string;
    originalAmount: string;
    currentBalance: string;
    newBalance: string;
    currentFullyPaid: boolean;
    newFullyPaid: boolean;
    changed: boolean;
  }

  const {
    data: reconcilePreview,
    isLoading: reconcilePreviewLoading,
    isError: reconcilePreviewFailed,
    refetch: refetchReconcilePreview,
  } = useQuery<{
    changes: ReconcileChange[];
    totalAdvances: number;
  }>({
    queryKey: keyOf("/api/factory/advances/reconcile/preview"),
    queryFn: () => readAdvances("/api/factory/advances/reconcile/preview"),
    enabled: reconcileOpen,
    staleTime: 15000,
  });

  const reconcileMutation = useSaveAction({
    mutationFn: async () => {
      assertRecordChange(recordChanges);
      const res = await apiRequest("POST", "/api/factory/advances/reconcile", {});
      return res.json();
    },
    invalidate: [
      ["/api/factory/advances"],
      ["/api/factory/advances/unvouchered"],
      ["/api/factory/advances/reconcile/preview"],
    ],
    success: (data) => ({ title: t("factory-payroll.reconciliationComplete"), description: data.message }),
    onSaved: () => setReconcileOpen(false),
    errorTitle: t("factory-payroll.reconcileFailed"),
  });

  const createMutation = useSaveAction({
    mutationFn: async (values: typeof form = form) => {
      assertRecordChange(recordChanges);
      const res = await apiRequest("POST", `/api/factory/workers/${values.workerId}/advances`, {
        advanceDate: values.advanceDate,
        amount: values.amount,
        cashAccountId: values.cashAccountId ? parseInt(values.cashAccountId) : undefined,
        notes: values.notes || undefined,
        repaymentType: values.repaymentType,
      });
      return res.json();
    },
    invalidate: [["/api/factory/advances"], ["/api/factory/advances/unvouchered"]],
    success: factoryPayrollText("factory-payroll.advanceRecorded"),
    onSaved: () => {
      setAddOpen(false);
      setForm({
        workerId: "",
        advanceDate: toIsoLocalDate(new Date()),
        amount: "",
        cashAccountId: "",
        notes: "",
        repaymentType: "salary_deduction",
      });
    },
    errorTitle: t("factory-payroll.saveFailed"),
  });

  const deleteMutation = useSaveAction({
    mutationFn: async (id: number) => {
      assertRecordChange(recordChanges);
      const res = await fetch(`/api/factory/advances/${id}`, { method: "DELETE", credentials: "include" });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || t("factory-payroll.failedToDelete"));
      }
      return res.json();
    },
    invalidate: [["/api/factory/advances"], ["/api/factory/advances/unvouchered"]],
    success: factoryPayrollText("factory-payroll.advanceDeleted"),
    onSaved: () => setDeleteTarget(null),
    errorTitle: t("factory-payroll.deleteFailed"),
  });

  const reverseMutation = useSaveAction({
    mutationFn: async (id: number) => {
      assertRecordChange(recordChanges);
      const res = await apiRequest("POST", `/api/factory/advances/${id}/reverse`, {});
      return res.json();
    },
    invalidate: [["/api/factory/advances"], ["/api/factory/advances/unvouchered"]],
    success: {
      title: t("factory-payroll.advanceReversed"),
      description: t("factory-payroll.advanceRestoredToOutstanding"),
    },
    onSaved: () => setReverseTarget(null),
    errorTitle: t("factory-payroll.reversalFailed"),
  });

  const bulkMutation = useSaveAction({
    mutationFn: async () => {
      assertRecordChange(recordChanges);
      const items = Array.from(bulkSelected)
        .map((wid) => ({ workerId: wid, amount: bulkAmounts[wid] || "" }))
        .filter((i) => parseFloat(i.amount) > 0);
      const res = await apiRequest("POST", "/api/factory/advances/bulk", {
        items,
        advanceDate: bulkForm.advanceDate,
        cashAccountId: bulkForm.cashAccountId ? parseInt(bulkForm.cashAccountId) : undefined,
        repaymentType: bulkForm.repaymentType,
        notes: bulkForm.notes || undefined,
      });
      return res.json();
    },
    invalidate: [["/api/factory/advances"], ["/api/factory/advances/unvouchered"]],
    success: (data) => ({
      title: t("factory-payroll.bulkAdvancesRecorded"),
      description: t("factory-payroll.advanceSCreated", { created: String(data.created) }),
    }),
    onSaved: () => {
      setBulkOpen(false);
      setBulkAmounts({});
      setBulkSelected(new Set());
      setBulkForm({
        advanceDate: toIsoLocalDate(new Date()),
        cashAccountId: "",
        repaymentType: "salary_deduction",
        notes: "",
      });
    },
    errorTitle: t("factory-payroll.saveFailed"),
  });

  const bulkUpdateCashAccountMutation = useSaveAction({
    mutationFn: async () => {
      assertRecordChange(recordChanges);
      const res = await apiRequest("POST", "/api/factory/advances/bulk-update-cash-account", {
        advanceIds: Array.from(selectedIds),
        cashAccountId: parseInt(bulkCashAccountId),
      });
      return res.json();
    },
    invalidate: [["/api/factory/advances"]],
    success: (data) => ({ title: t("factory-payroll.cashAccountsUpdated"), description: data.message }),
    onSaved: () => {
      setSelectedIds(new Set());
      setBulkCashAccountId("");
    },
    errorTitle: t("factory-payroll.updateFailed"),
  });

  const filtered = useMemo(() => {
    let list = Array.isArray(advances) ? advances : [];
    if (filterWorker !== "all") list = list.filter((a) => a.workerId === parseInt(filterWorker));
    return list;
  }, [advances, filterWorker]);

  const stats = useMemo(() => {
    const all = Array.isArray(advances) ? advances : [];
    const totalGiven = all.reduce((s, a) => s + parseFloat(a.amount || "0"), 0);
    const totalOutstanding = all
      .filter((a) => !a.fullyPaid)
      .reduce((s, a) => s + parseFloat(a.remainingBalance || "0"), 0);
    const outstandingCount = all.filter((a) => !a.fullyPaid).length;
    return { totalGiven, totalOutstanding, outstandingCount, total: all.length };
  }, [advances]);
  return {
    bulkMutation,
    bulkUpdateCashAccountMutation,
    createMutation,
    deleteMutation,
    filtered,
    reconcileMutation,
    reconcileOpen,
    reconcilePreview,
    reconcilePreviewLoading,
    reconcilePreviewFailed,
    refetchReconcilePreview,
    repayAuditMutation,
    reverseMutation,
    setReconcileOpen,
    stats,
  };
}
