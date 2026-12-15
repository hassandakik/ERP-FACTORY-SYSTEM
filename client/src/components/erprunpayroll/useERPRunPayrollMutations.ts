import type { PayrollPaymentFx } from "@/pages/payroll/PayrollCurrencyControl";
// Extracted from ./useERPRunPayrollModel.ts
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { PayrollRun } from "./types";
import { useERPRunPayrollStateModel } from "./useERPRunPayrollStateModel";
import { API } from "@/lib/api/endpoints";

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
      if (!res.ok) throw new Error(data.message || "Failed to pay");
      return data;
    },
    onSuccess: (_data) => {
      invalidatePaidPayrollQueries();
      hs.toast({ title: "Payroll paid", description: "Ledger entries created successfully." });
      hs.setPayDialogRun(null);
      hs.setPayAccountId("");
      // Print immediately after paying
      if (hs.payDialogRun) {
        const run = { ...hs.payDialogRun, status: "PAID" };
        setTimeout(() => printRun(run), 300);
      }
    },
    onError: (e: Error) => hs.toast({ title: "Update failed", description: e.message, variant: "destructive" }),
  });

  const deleteRunMutation = useMutation({
    mutationFn: async (runId: number) => {
      if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");
      const res = await apiRequest("DELETE", `/api/payroll/runs/${runId}`, undefined);
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.message || "Failed to delete");
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/payroll/runs"] });
      hs.toast({ title: "Draft deleted" });
      hs.setDeleteRunId(null);
    },
    onError: (e: Error) => hs.toast({ title: "Delete failed", description: e.message, variant: "destructive" }),
  });

  const undoRunMutation = useMutation({
    mutationFn: async (runId: number) => {
      if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");
      const res = await apiRequest("POST", `/api/payroll/runs/${runId}/undo`, {});
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.message || "Failed to undo");
      }
    },
    onSuccess: () => {
      invalidateUndonePayrollQueries();
      hs.toast({
        title: "Payroll undone",
        description: "Run reversed to draft. Ledger entries and advance deductions removed.",
      });
      hs.setUndoRunId(null);
    },
    onError: (e: Error) => hs.toast({ title: "Update failed", description: e.message, variant: "destructive" }),
  });

  // ── Helpers for the worker-salaries template ──────────────────────────────
  function getWorkerCodeById(employeeId: number): string {
    return hs.workerById[employeeId]?.code || "";
  }
  return { hs, payRunMutation, deleteRunMutation, undoRunMutation, getWorkerCodeById };
}
