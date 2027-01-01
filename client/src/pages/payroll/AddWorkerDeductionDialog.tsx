import type { UseFormReturn } from "react-hook-form";
import { toIsoLocalDate } from "@/lib/format/dates";
import { z } from "zod";
import type { Employee } from "@shared/schema";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import {
  FormNumberField,
  FormSelectField,
  FormTextareaField,
  FormTextField,
} from "@/components/form-dialog/FormDialogFields";
import { numberText, optionalText, requiredChoice, requiredText } from "@/components/form-dialog/formSchemas";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export const workerDeductionSchema = z.object({
  workerId: requiredChoice(),
  amount: numberText({ positive: true }),
  reason: optionalText(),
  deductionDate: requiredText(),
});

export type WorkerDeductionFormData = z.infer<typeof workerDeductionSchema>;

export function emptyWorkerDeduction(): WorkerDeductionFormData {
  return { workerId: "", amount: "", reason: "", deductionDate: toIsoLocalDate(new Date()) };
}

interface AddWorkerDeductionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: UseFormReturn<WorkerDeductionFormData>;
  workerStaff: Employee[];
  isPending: boolean;
  onSubmit: (data: WorkerDeductionFormData) => unknown;
}

export function AddWorkerDeductionDialog({
  open,
  onOpenChange,
  form,
  workerStaff,
  isPending,
  onSubmit,
}: AddWorkerDeductionDialogProps) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      title={t("payroll.addWorkerDeduction")}
      description={t("payroll.recordDeduction")}
      resetValues={emptyWorkerDeduction}
      onSubmit={onSubmit}
      pending={isPending}
      submit={{ label: t("payroll.saveDeduction"), testId: "button-save-deduction" }}
      otherErrors="caller"
      contentClassName="max-w-md"
      cancel={{ testId: "button-cancel-deduction" }}
    >
      <FormSelectField
        control={form.control}
        name="workerId"
        label={t("payroll.worker")}
        required
        testId="select-deduction-worker"
        placeholder={t("payroll.selectWorker")}
        options={workerStaff.map((w) => ({ value: String(w.id), label: `${w.firstName} ${w.lastName}` }))}
      />
      <FormNumberField
        control={form.control}
        name="amount"
        label={t("payroll.amount")}
        required
        testId="input-deduction-amount"
        inputProps={{ step: "0.01", min: "0.01", placeholder: "0.00" }}
      />
      <FormTextField
        control={form.control}
        name="deductionDate"
        label={t("payroll.date")}
        required
        testId="input-deduction-date"
        inputProps={{ type: "date" }}
      />
      <FormTextareaField
        control={form.control}
        name="reason"
        label={t("payroll.reasonOptional")}
        testId="textarea-deduction-reason"
        textareaProps={{ placeholder: t("payroll.eGDamageAbsence") }}
      />
    </FormDialog>
  );
}
