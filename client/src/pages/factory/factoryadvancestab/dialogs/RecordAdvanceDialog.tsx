/**
 * RecordAdvanceDialog — extracted from AdvancesView.tsx during the Phase 4 split.
 * The form is built on FormDialog; the page keeps the starting values in `form`.
 */
import { z } from "zod";

import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import {
  FormNumberField,
  FormSelectField,
  FormTextareaField,
  FormTextField,
} from "@/components/form-dialog/FormDialogFields";
import { numberText, optionalText, requiredChoice, requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { FormField, FormItem, FormLabel } from "@/components/ui/form";
import type { useAdvancesModel } from "../advances/useAdvancesModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, factoryPayrollText } from "@/i18n/catalog/factory-payroll";

type AdvancesModel = ReturnType<typeof useAdvancesModel>;

const advanceSchema = z.object({
  workerId: requiredChoice(),
  advanceDate: requiredText(),
  amount: numberText({ positive: true }),
  cashAccountId: z.string(),
  repaymentType: requiredChoice(),
  notes: optionalText(),
});

const REPAYMENT_OPTIONS = [
  {
    value: "salary_deduction",
    get label() {
      return factoryPayrollText("factory-payroll.deductFromSalary");
    },
  },
  {
    value: "manual_repayment",
    get label() {
      return factoryPayrollText("factory-payroll.manualRepaymentLoan");
    },
  },
];

interface RecordAdvanceDialogProps {
  addOpen: AdvancesModel["addOpen"];
  cashAccounts: AdvancesModel["cashAccounts"];
  createMutation: AdvancesModel["createMutation"];
  form: AdvancesModel["form"];
  setAddOpen: AdvancesModel["setAddOpen"];
  workers: AdvancesModel["workers"];
}

export function RecordAdvanceDialog({
  addOpen,
  cashAccounts,
  createMutation,
  form: startValues,
  setAddOpen,
  workers,
}: RecordAdvanceDialogProps) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const form = useFormDialogForm(advanceSchema, startValues);
  return (
    <FormDialog
      open={addOpen}
      onOpenChange={setAddOpen}
      form={form}
      title={t("factory-payroll.recordAdvance")}
      description={t("factory-payroll.giveACashAdvance")}
      resetValues={() => ({ ...startValues })}
      onSubmit={(values) => createMutation.mutateAsync(values)}
      pending={createMutation.isPending}
      submitLabel={t("factory-payroll.recordAdvance")}
      pendingLabel={t("factory-payroll.saving")}
      otherErrors="caller"
      submitTestId="button-submit-advance"
      cancelTestId="button-cancel-advance"
    >
      <FormSelectField
        control={form.control}
        name="workerId"
        label={t("factory-payroll.worker")}
        required
        testId="select-advance-worker"
        placeholder={t("factory-payroll.selectWorker")}
        options={(workers || []).map((w) => ({ value: String(w.id), label: w.fullName }))}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <FormTextField
          control={form.control}
          name="advanceDate"
          label={t("factory-payroll.date")}
          required
          testId="input-advance-date"
          inputProps={{ type: "date" }}
        />
        <FormNumberField
          control={form.control}
          name="amount"
          label={t("factory-payroll.amount3")}
          required
          testId="input-advance-amount"
          inputProps={{ min: "0", step: "0.01", placeholder: "0.00" }}
        />
      </div>
      <FormField
        control={form.control}
        name="cashAccountId"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("factory-payroll.cashAccount")}</FormLabel>
            <UnifiedAccountPicker
              options={(cashAccounts || []).map((account) => ({ value: String(account.id), name: account.name }))}
              value={field.value}
              onChange={field.onChange}
              placeholder={t("factory-payroll.selectCashAccountOptional")}
              testId="select-advance-cash-account"
            />
          </FormItem>
        )}
      />
      <FormSelectField
        control={form.control}
        name="repaymentType"
        label={t("factory-payroll.repaymentType")}
        testId="select-advance-repayment-type"
        options={REPAYMENT_OPTIONS}
      />
      <FormTextareaField
        control={form.control}
        name="notes"
        label={t("factory-payroll.notes")}
        testId="input-advance-notes"
        textareaProps={{ placeholder: t("factory-payroll.optionalNotes2"), className: "resize-none" }}
      />
    </FormDialog>
  );
}
