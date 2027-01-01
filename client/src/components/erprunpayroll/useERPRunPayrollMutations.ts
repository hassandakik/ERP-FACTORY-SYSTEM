import type { PayrollPaymentFx } from "@/pages/payroll/PayrollCurrencyControl";
// Extracted from ./useERPRunPayrollModel.ts
import { useSaveAction } from "@/hooks/use-save-action";
import { apiRequest } from "@/lib/queryClient";
import type { PayrollRun } from "./types";
import { useERPRunPayrollStateModel } from "./useERPRunPayrollStateModel";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog, payrollText } from "@/i18n/catalog/payroll";
import { refreshLists } from "@/lib/refreshGroups";

function invalidatePaidPayrollQueries() {
  refreshLists([
    ["/api/salary-advances"],
    [API.payroll.runs.path],
    [API.ledgerAccounts.list.path],
    ["/api/payroll/worker-deductions"],
  ]);
}

function invalidateUndonePayrollQueries() {
  refreshLists([
    [API.payroll.runs.path],
    ["/api/salary-advances"],
    ["/api/payroll/worker-deductions"],
    [API.vouchers.root.path],
    [API.ledgerAccounts.list.path],
  ]);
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
      const res = await apiRequest("PATCH", `/api/payroll/runs/${runId}`, {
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
      await apiRequest("DELETE", `/api/payroll/runs/${runId}`, undefined);
    },
    invalidate: [[API.payroll.runs.path]],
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
