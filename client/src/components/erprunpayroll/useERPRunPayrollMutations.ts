import type { PayrollPaymentFx } from "@/pages/payroll/PayrollCurrencyControl";
// Extracted from ./useERPRunPayrollModel.ts
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { PayrollRun } from "./types";
import { useERPRunPayrollStateModel } from "./useERPRunPayrollStateModel";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog, payrollText } from "@/i18n/catalog/payroll";
import { saveErrorToast } from "@/lib/saveErrorToast";

function invalidatePaidPayrollQueries() {
  void queryClient.invalidateQueries({ queryKey: ["/api/payroll/runs"] });
  void queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path] });
  void queryClient.invalidateQueries({ queryKey: ["/api/payroll/worker-deductions"] });
}

function invalidateUndonePayrollQueries() {
  void queryClient.invalidateQueries({ queryKey: ["/api/payroll/runs"] });
  void queryClient.invalidateQueries({ queryKey: ["/api/salary-advances"] });
  void queryClient.invalidateQueries({ queryKey: ["/api/payroll/worker-deductions"] });
  void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
  void queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path] });
}

export function useERPRunPayrollMutations(printRun: (run: PayrollRun) => void) {
  const { t } = useModuleTranslation(payrollCatalog);
  const hs = useERPRunPayrollStateModel();

  const payRunMutation = useMutation({
    mutationFn: async ({
      runId,
      accountId,
      currency,
      exchangeRate,
    }: { runId: number; accountId: string } & PayrollPaymentFx) => {
      if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");
      const res = await apiRequest("PATCH", `/api/payroll/runs/${runId}`, {
        action: "pay",
        currency,
        exchangeRate,
        paymentAccountId: parseInt(accountId),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || payrollText("payroll.failedToPay"));
      return data;
    },
    onSuccess: (_data) => {
      invalidatePaidPayrollQueries();
      hs.toast({ title: t("payroll.payrollPaid"), description: t("payroll.ledgerEntriesCreated") });
      hs.setPayDialogRun(null);
      hs.setPayAccountId("");
      // Print immediately after paying
      if (hs.payDialogRun) {
        const run = { ...hs.payDialogRun, status: "PAID" };
        setTimeout(() => printRun(run), 300);
      }
    },
    onError: saveErrorToast(hs.toast, { title: t("payroll.updateFailed") }),
  });

  const deleteRunMutation = useMutation({
    mutationFn: async (runId: number) => {
      if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");
      await apiRequest("DELETE", `/api/payroll/runs/${runId}`, undefined);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/payroll/runs"] });
      hs.toast({ title: t("payroll.draftDeleted") });
      hs.setDeleteRunId(null);
    },
    onError: saveErrorToast(hs.toast, { title: t("payroll.deleteFailed") }),
  });

  const undoRunMutation = useMutation({
    mutationFn: async (runId: number) => {
      if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");
      await apiRequest("POST", `/api/payroll/runs/${runId}/undo`, {});
    },
    onSuccess: () => {
      invalidateUndonePayrollQueries();
      hs.toast({ title: t("payroll.payrollUndone"), description: t("payroll.runReversedDraft") });
      hs.setUndoRunId(null);
    },
    onError: saveErrorToast(hs.toast, { title: t("payroll.updateFailed") }),
  });

  // ── Helpers for the worker-salaries template ──────────────────────────────
  function getWorkerCodeById(employeeId: number): string {
    return hs.workerById[employeeId]?.code || "";
  }
  return { hs, payRunMutation, deleteRunMutation, undoRunMutation, getWorkerCodeById };
}
