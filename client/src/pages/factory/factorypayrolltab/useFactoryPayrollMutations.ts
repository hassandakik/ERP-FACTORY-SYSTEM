// Extracted from ./useFactoryPayroll.tsx
import { useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import type { PayrollGroup } from "./types";
import { useFactoryPayrollDataModel } from "./useFactoryPayrollDataModel";
import { API } from "@/lib/api/endpoints";

export function useFactoryPayrollMutations() {
  const hs = useFactoryPayrollDataModel();

  const markPaidMutation = useMutation({
    mutationFn: async ({ id, cashId, paymentDate }: { id: number; cashId: string; paymentDate: string }) => {
      if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");
      const res = await apiRequest("PATCH", `/api/factory/payrolls/${id}/mark-paid`, {
        cashAccountId: cashId ? parseInt(cashId) : undefined,
        paymentDate,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed");
      return data;
    },
    onSuccess: (_, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/payrolls"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/advances"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/advances/unvouchered"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      hs.setPaidPayrollIds([vars.id]);
      hs.setPrintSummaryOpen(true);
      hs.setPayOpen(false);
      hs.setPayTargetId(null);
      hs.setPayCashAccountId("");
    },
    onError: (err: Error) => {
      if (err?._handledGlobally) return;
      hs.toast({ title: "Update failed", description: err.message, variant: "destructive" });
    },
  });

  const bulkMarkPaidMutation = useMutation({
    mutationFn: async ({ cashId, paymentDate }: { cashId: string; paymentDate: string }) => {
      if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");
      const res = await apiRequest("POST", "/api/factory/payrolls/mark-paid-bulk", {
        payrollIds: [...hs.selectedIds],
        cashAccountId: cashId ? parseInt(cashId) : undefined,
        paymentDate,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed");
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/payrolls"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/advances"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/advances/unvouchered"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      hs.setPaidPayrollIds([...hs.selectedIds]);
      hs.setPrintSummaryOpen(true);
      hs.setSelectedIds(new Set());
      hs.setBulkPayOpen(false);
      hs.setBulkCashAccountId("");
    },
    onError: (err: Error) => {
      if (err?._handledGlobally) return;
      hs.toast({ title: "Update failed", description: err.message, variant: "destructive" });
    },
  });

  // A paid record must first reverse its payment posting and then remove the
  // generated draft. The undo API intentionally performs these as separate steps.
  const deletePayrollCompletely = async (id: number) => {
    if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");
    const undo = async () => {
      const res = await apiRequest("POST", `/api/factory/payroll/${id}/undo`);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to reverse payroll");
      }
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
        title: "Payroll deleted",
        description: "Payment postings reversed, payroll removed, and advances restored.",
      });
      hs.setDeleteTargetId(null);
    },
    onError: (err: Error) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/payrolls"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      if (err?._handledGlobally) return;
      hs.toast({
        title: "Payroll deletion incomplete",
        description: err.message + ". Reload the payroll to see its current status before retrying.",
        variant: "destructive",
      });
    },
  });

  const undoMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");
      const res = await apiRequest("POST", `/api/factory/payroll/${id}/undo`);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to undo");
      }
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
          ? "Payroll reverted to Draft — payment and accounting entries removed"
          : "Payroll deleted and advances restored";
      hs.toast({ title: "Undo successful", description: msg });
      hs.setUndoTargetId(null);
    },
    onError: (err: Error) => {
      if (err?._handledGlobally) return;
      hs.toast({ title: "Undo failed", description: err.message, variant: "destructive" });
    },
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
      hs.toast({ title: "Batch deleted", description: "All records reversed and accounting entries removed." });
      hs.setDeleteBatchGroup(null);
    },
    onError: (err: Error) => {
      if (err?._handledGlobally) return;
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/payrolls"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      hs.toast({
        title: "Batch delete incomplete",
        description: err.message + ". Some records may already have been reversed; refresh before retrying.",
        variant: "destructive",
      });
    },
  });
  return { hs, markPaidMutation, bulkMarkPaidMutation, deleteMutation, undoMutation, batchDeleteMutation };
}
