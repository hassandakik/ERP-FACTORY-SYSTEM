import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";
import { useState } from "react";
import type { Employee } from "@shared/schema";
import { toIsoLocalDate } from "@/lib/format/dates";
import type { PayrollActionEnv } from "./payrollContracts";
import type { WorkerDeductionDialogProps } from "./PayrollDialogs";
import { usePayrollSaveAction } from "./usePayrollSaveAction";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog, payrollText } from "@/i18n/catalog/payroll";

/** "Add deduction" on a worker row: a pending deduction taken from a later payroll run. */
const deductionSchema = z.object({
  amount: z.string(),
  reason: z.string(),
  date: z.string(),
});

export type WorkerDeductionForm = z.input<typeof deductionSchema>;

export function useWorkerDeduction(env: PayrollActionEnv): {
  openDeduction: (worker: Employee) => void;
  dialogProps: WorkerDeductionDialogProps;
} {
  const { t } = useModuleTranslation(payrollCatalog);
  const [target, setTarget] = useState<Employee | null>(null);
  const form = useFormDialogForm(deductionSchema, { amount: "", reason: "", date: toIsoLocalDate(new Date()) });
  const [amount] = useFormDialogValue(form, "amount");
  const [reason] = useFormDialogValue(form, "reason");
  const [date] = useFormDialogValue(form, "date");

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
    },
    errorTitle: t("payroll.saveFailed"),
  });

  return {
    openDeduction: setTarget,
    dialogProps: {
      target,
      onClose: () => setTarget(null),
      form,
      mutation,
    },
  };
}
