/** Credits a bonus to an employee; the page asks for an administrator first when that is required. */
import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import {
  FormNumberField,
  FormSelectField,
  FormTextareaField,
  FormTextField,
} from "@/components/form-dialog/FormDialogFields";
import { numberText, requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";
import { emptyBonusForm, type useFactoryEmployeeBonusesTabState } from "./useFactoryEmployeeBonusesTabState";

const bonusSchema = z.object({
  employeeId: requiredChoice(),
  bonusDate: z.string(),
  amount: numberText(),
  notes: z.string(),
});

export function FactoryEmployeeBonusDialog({
  addMutation,
  addOpen,
  employees,
  setAddOpen,
  wrapAdminAction,
}: Pick<
  ReturnType<typeof useFactoryEmployeeBonusesTabState>,
  "addMutation" | "addOpen" | "employees" | "setAddOpen" | "wrapAdminAction"
>) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const form = useFormDialogForm(bonusSchema, emptyBonusForm());
  return (
    <FormDialog
      open={addOpen}
      onOpenChange={setAddOpen}
      form={form}
      title={t("factory-payroll.addEmployeeBonus")}
      description={t("factory-payroll.theBonusAmountWill")}
      resetValues={emptyBonusForm}
      onSubmit={(values) => wrapAdminAction(() => addMutation.mutate(values), t("factory-payroll.creditBonus"))}
      pending={addMutation.isPending}
      submit={{ label: t("factory-payroll.creditBonus"), testId: "button-confirm-add-bonus" }}
      otherErrors="caller"
    >
      <FormSelectField
        control={form.control}
        name="employeeId"
        label={t("factory-payroll.employee")}
        required
        testId="select-bonus-employee"
        placeholder={t("factory-payroll.selectEmployee")}
        options={employees.map((e) => ({ value: String(e.id), label: [e.firstName, e.lastName].join(" ") }))}
      />
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
        <FormTextField
          control={form.control}
          name="bonusDate"
          label={t("factory-payroll.date")}
          testId="input-bonus-date"
          inputProps={{ type: "date" }}
        />
        <FormNumberField
          control={form.control}
          name="amount"
          label={t("factory-payroll.amount")}
          required
          testId="input-bonus-amount"
          inputProps={{ placeholder: "0.00" }}
        />
      </div>
      <FormTextareaField
        control={form.control}
        name="notes"
        label={t("factory-payroll.notesOptional")}
        testId="input-bonus-notes"
        textareaProps={{ placeholder: t("factory-payroll.eGPerformanceBonus"), rows: 2 }}
      />
    </FormDialog>
  );
}
