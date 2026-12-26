// Extracted from ./FactoryEmployeeAdvancesTab.tsx; the form is built on FormDialog.
import type { Control } from "react-hook-form";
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
import { FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useFactoryEmployeeAdvancesTabState } from "./useFactoryEmployeeAdvancesTabState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

const employeeAdvanceSchema = z.object({
  employeeId: requiredChoice(),
  advanceDate: requiredText(),
  amount: numberText({ positive: true }),
  cashAccountId: requiredChoice(),
  notes: optionalText(),
});

export function FactoryEmployeeAdvancesTabDialog({
  addForm,
  addMutation,
  addOpen,
  cashAccounts,
  employees,
  setAddOpen,
}: Pick<
  ReturnType<typeof useFactoryEmployeeAdvancesTabState>,
  "addForm" | "addMutation" | "addOpen" | "cashAccounts" | "employees" | "setAddOpen"
>) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const form = useFormDialogForm(employeeAdvanceSchema, addForm);
  return (
    <FormDialog
      open={addOpen}
      onOpenChange={setAddOpen}
      form={form}
      title={t("factory-payroll.addEmployeeAdvance")}
      description={t("factory-payroll.recordAnAdvancePaid")}
      resetValues={() => ({ ...addForm })}
      onSubmit={(values) => addMutation.mutateAsync(values)}
      pending={addMutation.isPending}
      submitLabel={t("factory-payroll.saveAdvance")}
      otherErrors="caller"
      submitTestId="button-confirm-add-advance"
    >
      <FormSelectField
        control={form.control}
        name="employeeId"
        label={t("factory-payroll.employee")}
        required
        testId="select-add-employee"
        placeholder={t("factory-payroll.selectEmployee")}
        options={employees.map((e) => ({ value: String(e.id), label: `${e.firstName} ${e.lastName}` }))}
      />
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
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
          label={t("factory-payroll.amount")}
          required
          testId="input-advance-amount"
          inputProps={{ placeholder: "0.00" }}
        />
      </div>
      <CashAccountField control={form.control} cashAccounts={cashAccounts} />
      <FormTextareaField
        control={form.control}
        name="notes"
        label={t("factory-payroll.notes")}
        testId="input-advance-notes"
        textareaProps={{ placeholder: t("factory-payroll.optionalNotes"), rows: 2 }}
      />
    </FormDialog>
  );
}

/** The required cash account the advance is paid from. */
function CashAccountField({
  control,
  cashAccounts,
}: {
  control: Control<z.infer<typeof employeeAdvanceSchema>>;
  cashAccounts: ReturnType<typeof useFactoryEmployeeAdvancesTabState>["cashAccounts"];
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <FormField
      control={control}
      name="cashAccountId"
      render={({ field }) => (
        <FormItem>
          <FormLabel>{t("factory-payroll.cashAccount")}</FormLabel>
          <UnifiedAccountPicker
            options={cashAccounts.map((account) => ({ value: String(account.id), name: account.name }))}
            value={field.value}
            onChange={field.onChange}
            placeholder={t("factory-payroll.selectAccount")}
            testId="select-cash-account"
          />
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
