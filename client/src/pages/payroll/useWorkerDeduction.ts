import { useState } from "react";
import type { Employee } from "@shared/schema";
import { toIsoLocalDate } from "@/lib/format/dates";
import type { PayrollActionEnv } from "./payrollContracts";
import type { WorkerDeductionDialogProps } from "./PayrollDialogs";
import { usePayrollSaveAction } from "./usePayrollSaveAction";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog, payrollText } from "@/i18n/catalog/payroll";

/** "Add deduction" on a worker row: a pending deduction taken from a later payroll run. */
export function useWorkerDeduction(env: PayrollActionEnv): {
  openDeduction: (worker: Employee) => void;
  dialogProps: WorkerDeductionDialogProps;
} {
  const { t } = useModuleTranslation(payrollCatalog);
  const [target, setTarget] = useState<Employee | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [date, setDate] = useState(toIsoLocalDate(new Date()));

  const mutation = usePayrollSaveAction({
    mutationFn: async () => {
      env.assertCanChangeRecords();
      if (!target) throw new Error(payrollText("payroll.noWorkerSelected"));
      return await env.apiRequest("POST", `/api/payroll/workers/${target.id}/deductions`, {
        amount,
        reason: reason || null,
        deductionDate: date,
      });
    },
    success: { title: t("payroll.deductionAdded"), description: t("payroll.pendingDeduction") },
    onSaved: () => {
      setTarget(null);
      setAmount("");
      setReason("");
    },
    errorTitle: t("payroll.saveFailed"),
  });

  return {
    openDeduction: setTarget,
    dialogProps: {
      target,
      onClose: () => setTarget(null),
      amount,
      setAmount,
      reason,
      setReason,
      date,
      setDate,
      mutation,
    },
  };
}
