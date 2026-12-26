import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useMutation } from "@tanstack/react-query";
import { zodResolver } from "@/lib/form-resolver";
import { queryClient } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import type { BulkPaymentDialogProps } from "./BulkPaymentDialog";
import type { PayrollActionEnv, PayrollEmployee, WorkerOverrideMap, WorkerPaymentMap } from "./payrollContracts";
import { type BulkPaymentFormData, bulkPaymentSchema } from "./payrollSchemas";
import { bulkPayWorkerLines } from "./payrollUtils";
import type { PayrollDirectory } from "./usePayrollData";
import { payrollText } from "@/i18n/catalog/payroll";

/** Merges each worker's monthly salary (the default pay) with what the user changed. */
export function buildWorkerPayments(workers: PayrollEmployee[], overrides: WorkerOverrideMap): WorkerPaymentMap {
  const map: WorkerPaymentMap = {};
  workers.forEach((w) => {
    const override = overrides[w.id] || {};
    map[w.id] = {
      selected: override.selected ?? false,
      amount: override.amount ?? (w.monthlySalary || "0"),
      manuallyEdited: override.manuallyEdited ?? false,
    };
  });
  return map;
}

/** Selecting workers and setting each one's pay amount on the Workers tab. */
export interface WorkerPaymentSelection {
  workerPayments: WorkerPaymentMap;
  selectedPayments: PayrollEmployee[];
  totalAmount: number;
  toggleWorker: (workerId: number) => void;
  updateAmount: (workerId: number, amount: string) => void;
  /** Selects (or clears) every given worker at once. */
  setWorkersSelected: (workerIds: number[], selected: boolean) => void;
  openBulkPayment: () => void;
}

/** How many workers were paid. */
const workersPaidMessage = (selectedPayments: PayrollEmployee[]) => ({
  title: payrollText("payroll.saved"),
  description: payrollText("payroll.paidWorkers", { count: String(selectedPayments.length) }),
});

export function useWorkerPayments(
  env: PayrollActionEnv,
  directory: Pick<PayrollDirectory, "workerStaff" | "cashAccounts" | "bankAccounts" | "bankAccountsLoading">
): { selection: WorkerPaymentSelection; bulkPaymentDialogProps: BulkPaymentDialogProps } {
  const { workerStaff } = directory;
  const [workerOverrides, setWorkerOverrides] = useState<WorkerOverrideMap>({});
  const [bulkPaymentDialogOpen, setBulkPaymentDialogOpen] = useState(false);
  const bulkPaymentForm = useForm<BulkPaymentFormData>({ resolver: zodResolver(bulkPaymentSchema) });

  const workerPayments = useMemo(
    () => buildWorkerPayments(workerStaff, workerOverrides),
    [workerStaff, workerOverrides]
  );
  const selectedPayments = useMemo(
    () => workerStaff.filter((w) => workerPayments[w.id]?.selected),
    [workerStaff, workerPayments]
  );
  const totalAmount = useMemo(
    () => selectedPayments.reduce((s, w) => s + parseFloat(workerPayments[w.id]?.amount || "0"), 0),
    [selectedPayments, workerPayments]
  );
  // A worker paid their saved ZMW salary is paid in ZMW; a typed amount is USD.
  const selectedPaymentsSummary = useMemo(
    () =>
      selectedPayments.map((w) => ({
        workerId: w.id,
        amount: workerPayments[w.id]?.amount || "0",
        nativeSalary: workerPayments[w.id]?.manuallyEdited ? null : (w.monthlySalaryZmw ?? null),
      })),
    [selectedPayments, workerPayments]
  );

  const bulkPaymentMutation = useMutation({
    mutationFn: async (data: BulkPaymentFormData) => {
      env.assertCanChangeRecords();
      const payments = bulkPayWorkerLines(selectedPayments, workerPayments).map((payment) => ({
        ...payment,
        ...(selectedPayments.find((worker) => worker.id === payment.employeeId)?.monthlySalaryZmw != null &&
        !workerPayments[payment.employeeId]?.manuallyEdited
          ? { useNativeSalary: true }
          : {}),
      }));
      return env.apiRequest("POST", "/api/payroll/bulk-pay-workers", {
        payments,
        currency: data.currency,
        exchangeRate: data.exchangeRate,
        paymentAccountType: data.paymentAccountType,
        paymentAccountId: data.paymentAccountId,
        date: data.date,
        notes: data.notes || "",
      });
    },
    onSuccess: () => {
      env.toast(workersPaidMessage(selectedPayments));
      void queryClient.invalidateQueries({ queryKey: [API.employees.list.path, env.companyId] });
      setBulkPaymentDialogOpen(false);
      bulkPaymentForm.reset();
      setWorkerOverrides({});
    },
    onError: env.showError(payrollText("payroll.saveFailed")),
  });

  return {
    selection: {
      workerPayments,
      selectedPayments,
      totalAmount,
      toggleWorker: (id) =>
        setWorkerOverrides((previous) => ({
          ...previous,
          [id]: { ...previous[id], selected: !previous[id]?.selected },
        })),
      updateAmount: (id, amount) =>
        setWorkerOverrides((previous) => ({ ...previous, [id]: { ...previous[id], amount, manuallyEdited: true } })),
      setWorkersSelected: (workerIds, selected) =>
        setWorkerOverrides((previous) => {
          const next = { ...previous };
          workerIds.forEach((id) => {
            next[id] = { ...next[id], selected };
          });
          return next;
        }),
      openBulkPayment: () => setBulkPaymentDialogOpen(true),
    },
    bulkPaymentDialogProps: {
      open: bulkPaymentDialogOpen,
      onOpenChange: setBulkPaymentDialogOpen,
      selectedPayments: selectedPaymentsSummary,
      totalAmount,
      workerStaff,
      form: bulkPaymentForm,
      mutation: bulkPaymentMutation,
      cashAccounts: directory.cashAccounts,
      bankAccounts: directory.bankAccounts,
      bankAccountsLoading: directory.bankAccountsLoading,
    },
  };
}
