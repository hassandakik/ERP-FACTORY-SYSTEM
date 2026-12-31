import type { PayrollPaymentFx } from "@/pages/payroll/PayrollCurrencyControl";
// Extracted from ./useERPRunPayrollModel.ts
import { useSaveAction } from "@/hooks/use-save-action";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { PayrollRun } from "./types";
import { useERPRunPayrollStateModel } from "./useERPRunPayrollStateModel";
import { API } from "@/lib/api/endpoints";
import { payrollRunPath } from "@/lib/api/payrollRunPaths";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog, payrollText } from "@/i18n/catalog/payroll";

function invalidatePaidPayrollQueries() {
  void queryClient.invalidateQueries({ queryKey: ["/api/salary-advances"] });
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

  const payRunMutation = useSaveAction({
    mutationFn: async ({
      runId,
      accountId,
      currency,
      exchangeRate,
    }: { runId: number; accountId: string } & PayrollPaymentFx) => {
      if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");
      const res = await apiRequest("PATCH", payrollRunPath(runId), {
        action: "pay",
        advanceReview: hs.payDialogRun?.id === runId ? hs.payDialogRun.advanceReview : undefined,
        currency,
        exchangeRate,
        paymentAccountId: parseInt(accountId),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || payrollText("payroll.failedToPay"));
      return data;
    },
    success: { title: t("payroll.payrollPaid"), description: t("payroll.ledgerEntriesCreated") },
    onSaved: () => {
      invalidatePaidPayrollQueries();
      hs.setPayDialogRun(null);
      hs.setPayAccountId("");
      // Print immediately after paying
      if (hs.payDialogRun) {
        const run = { ...hs.payDialogRun, status: "PAID" };
        setTimeout(() => printRun(run), 300);
      }
    },
    errorTitle: t("payroll.updateFailed"),
  });

  const deleteRunMutation = useSaveAction({
    mutationFn: async (runId: number) => {
      if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");
      await apiRequest("DELETE", payrollRunPath(runId), undefined);
    },
    invalidate: [["/api/payroll/runs"]],
    success: t("payroll.draftDeleted"),
    onSaved: () => {
      hs.setDeleteRunId(null);
    },
    errorTitle: t("payroll.deleteFailed"),
  });

  const undoRunMutation = useSaveAction({
    mutationFn: async (runId: number) => {
      if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");
      await apiRequest("POST", `/api/payroll/runs/${runId}/undo`, {});
    },
    success: { title: t("payroll.payrollUndone"), description: t("payroll.runReversedDraft") },
    onSaved: () => {
      invalidateUndonePayrollQueries();
      hs.setUndoRunId(null);
    },
    errorTitle: t("payroll.updateFailed"),
  });

  // ── Helpers for the worker-salaries template ──────────────────────────────
  function getWorkerCodeById(employeeId: number): string {
    return hs.workerById[employeeId]?.code || "";
  }
  return { hs, payRunMutation, deleteRunMutation, undoRunMutation, getWorkerCodeById };
}
