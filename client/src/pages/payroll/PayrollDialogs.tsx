import type { UseFormReturn } from "react-hook-form";
import type { PayrollMutation } from "./payrollContracts";
import type { WorkerDeductionForm } from "./useWorkerDeduction";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import type { Employee } from "@shared/schema";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export interface WorkerDeductionDialogProps {
  target: Employee | null;
  onClose: () => void;
  form: UseFormReturn<WorkerDeductionForm>;
  mutation: PayrollMutation;
}

export function WorkerDeductionDialog({ target, onClose, form, mutation }: WorkerDeductionDialogProps) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <FormDialog
      open={!!target}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      form={form}
      resetValues={() => ({ amount: "", reason: "", date: form.getValues("date") })}
      title={t("payroll.addDeduction")}
      description={
        target
          ? t("payroll.deductionPending", {
              filter: String([target.firstName, target.lastName].filter(Boolean).join(" ")),
            })
          : t("payroll.addPendingDeduction")
      }
      onSubmit={() => mutation.mutateAsync()}
      otherErrors="caller"
      submitKey="none"
      pending={mutation.isPending}
      submit={{
        disabled: !form.watch("amount"),
        label: t("payroll.saveDeduction"),
        pendingLabel: t("payroll.saveDeduction"),
        testId: "button-submit-worker-deduction",
      }}
      cancel={{ label: t("payroll.cancel"), testId: "button-cancel-worker-deduction" }}
      contentTestId="dialog-worker-deduction"
    >
      <FormNumberField
        control={form.control}
        name="amount"
        label={t("payroll.amount")}
        inputProps={{ min: "0.01", step: "0.01", placeholder: "0.00" }}
        testId="input-worker-deduction-amount"
      />
      <FormTextField
        control={form.control}
        name="reason"
        label={t("payroll.reasonOptionalLabel")}
        inputProps={{ placeholder: t("payroll.eGUniformDamage") }}
        testId="input-worker-deduction-reason"
      />
      <FormTextField
        control={form.control}
        name="date"
        label={t("payroll.date")}
        inputProps={{ type: "date" }}
        testId="input-worker-deduction-date"
      />
    </FormDialog>
  );
}
