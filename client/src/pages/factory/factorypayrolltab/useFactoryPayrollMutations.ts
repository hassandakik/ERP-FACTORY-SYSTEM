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
    invalidate: [
      ["/api/factory/payrolls"],
      ["/api/factory/advances"],
      ["/api/factory/advances/unvouchered"],
      [API.factory.workers.path],
    ],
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
    invalidate: [
      ["/api/factory/payrolls"],
      ["/api/factory/advances"],
      ["/api/factory/advances/unvouchered"],
      [API.factory.workers.path],
    ],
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

  const deleteMutation = useMutation({
    mutationFn: deletePayrollCompletely,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/payrolls"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/advances"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/advances/unvouchered"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      hs.toast({
        title: t("factory-payroll.payrollDeleted"),
        description: t("factory-payroll.paymentPostingsReversedPayroll"),
      });
      hs.setDeleteTargetId(null);
    },
    onError: (err: Error) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/payrolls"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      if (err?._handledGlobally) return;
      hs.toast({
        title: t("factory-payroll.payrollDeletionIncomplete"),
        description: t("factory-payroll.reloadThePayrollTo", { message: String(err.message) }),
        variant: "destructive",
      });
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

  const batchDeleteMutation = useMutation({
    mutationFn: async (group: PayrollGroup) => {
      if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");
      for (const p of group.records) {
        await deletePayrollCompletely(p.id);
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/payrolls"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/advances"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/advances/unvouchered"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      hs.toast({ title: t("factory-payroll.batchDeleted"), description: t("factory-payroll.allRecordsReversedAnd") });
      hs.setDeleteBatchGroup(null);
    },
    onError: (err: Error) => {
      if (err?._handledGlobally) return;
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/payrolls"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      hs.toast({
        title: t("factory-payroll.batchDeleteIncomplete"),
        description: t("factory-payroll.someRecordsMayAlready", { message: String(err.message) }),
        variant: "destructive",
      });
    },
  });
  return { hs, markPaidMutation, bulkMarkPaidMutation, deleteMutation, undoMutation, batchDeleteMutation };
}
