// Extracted from ./useFactoryPayroll.tsx
import { useSaveAction } from "@/hooks/use-save-action";
import { useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import type { PayrollGroup } from "./types";
import { useFactoryPayrollDataModel } from "./useFactoryPayrollDataModel";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, factoryPayrollText } from "@/i18n/catalog/factory-payroll";
import { saveErrorToast } from "@/lib/saveErrorToast";
import { isHandledGlobally } from "@/lib/saveErrorToast";
import { refreshGroups } from "@/lib/refreshGroups";

export function useFactoryPayrollMutations() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const hs = useFactoryPayrollDataModel();

  const markPaidMutation = useSaveAction({
    mutationFn: async ({ id, cashId, paymentDate }: { id: number; cashId: string; paymentDate: string }) => {
      if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");
      const res = await apiRequest("PATCH", `/api/factory/payrolls/${id}/mark-paid`, {
        cashAccountId: cashId ? parseInt(cashId) : undefined,
        paymentDate,
      });
      const data = await res.json();
      return data;
    },
    invalidate: refreshGroups.factoryPayroll,
    onSaved: (_, vars) => {
      hs.setPaidPayrollIds([vars.id]);
      hs.setPrintSummaryOpen(true);
      hs.setPayOpen(false);
      hs.setPayTargetId(null);
      hs.setPayCashAccountId("");
    },
    errorTitle: t("factory-payroll.updateFailed"),
  });

  const bulkMarkPaidMutation = useSaveAction({
    mutationFn: async ({ cashId, paymentDate }: { cashId: string; paymentDate: string }) => {
      if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");
      const res = await apiRequest("POST", "/api/factory/payrolls/mark-paid-bulk", {
        payrollIds: [...hs.selectedIds],
        cashAccountId: cashId ? parseInt(cashId) : undefined,
        paymentDate,
      });
      const data = await res.json();
      return data;
    },
    invalidate: refreshGroups.factoryPayroll,
    onSaved: () => {
      hs.setPaidPayrollIds([...hs.selectedIds]);
      hs.setPrintSummaryOpen(true);
      hs.setSelectedIds(new Set());
      hs.setBulkPayOpen(false);
      hs.setBulkCashAccountId("");
    },
    errorTitle: t("factory-payroll.updateFailed"),
  });

  // A paid record must first reverse its payment posting and then remove the
  // generated draft. The undo API intentionally performs these as separate steps.
  const deletePayrollCompletely = async (id: number) => {
    if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");
    const undo = async () => {
      const res = await apiRequest("POST", `/api/factory/payroll/${id}/undo`);
      return res.json() as Promise<{ previousStatus: string }>;
    };
    const result = await undo();
    if (result.previousStatus === "PAID") {
      await undo();
    }
  };

  const deleteMutation = useSaveAction({
    mutationFn: deletePayrollCompletely,
    invalidate: [...refreshGroups.factoryPayroll, [API.factory.daybook.path], [API.vouchers.root.path]],
    success: {
      title: t("factory-payroll.payrollDeleted"),
      description: t("factory-payroll.paymentPostingsReversedPayroll"),
    },
    onSaved: () => hs.setDeleteTargetId(null),
    errorTitle: t("factory-payroll.payrollDeletionIncomplete"),
    errorText: (err) => t("factory-payroll.reloadThePayrollTo", { message: String(err.message) }),
    onFailed: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/payrolls"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
    },
  });

  const undoMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");
      const res = await apiRequest("POST", `/api/factory/payroll/${id}/undo`);
      return res.json();
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/payrolls"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/advances"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/advances/unvouchered"] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      const msg =
        data.previousStatus === "PAID"
          ? factoryPayrollText("factory-payroll.payrollRevertedToDraftPayment")
          : factoryPayrollText("factory-payroll.payrollDeletedAndAdvancesRestored");
      hs.toast({ title: t("factory-payroll.undoSuccessful"), description: msg });
      hs.setUndoTargetId(null);
    },
    onError: saveErrorToast(hs.toast, { title: t("factory-payroll.undoFailed") }),
  });

  const batchDeleteMutation = useSaveAction({
    mutationFn: async (group: PayrollGroup) => {
      if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");
      for (const p of group.records) {
        await deletePayrollCompletely(p.id);
      }
    },
    invalidate: [...refreshGroups.factoryPayroll, [API.factory.daybook.path], [API.vouchers.root.path]],
    success: { title: t("factory-payroll.batchDeleted"), description: t("factory-payroll.allRecordsReversedAnd") },
    onSaved: () => hs.setDeleteBatchGroup(null),
    errorTitle: t("factory-payroll.batchDeleteIncomplete"),
    errorText: (err) => t("factory-payroll.someRecordsMayAlready", { message: String(err.message) }),
    onFailed: (err) => {
      if (isHandledGlobally(err)) return;
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/payrolls"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
    },
  });
  return { hs, markPaidMutation, bulkMarkPaidMutation, deleteMutation, undoMutation, batchDeleteMutation };
}
