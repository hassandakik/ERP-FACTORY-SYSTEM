/** Records money an employee pays back on an advance. */
import { z } from "zod";

import { FormAccountField } from "@/components/form-dialog/FormAccountField";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormTextareaField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { numberText, requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";
import type { useFactoryEmployeeAdvancesTabState } from "./useFactoryEmployeeAdvancesTabState";

const repaymentSchema = z.object({
  repaymentDate: z.string(),
  amount: numberText(),
  cashAccountId: requiredChoice(),
  notes: z.string(),
});

/** The row button puts the starting values (the whole remaining balance) in `repayForm`. */
export function FactoryEmployeeRepaymentDialog({
  cashAccounts,
  repayForm: startValues,
  repayMutation,
  repayOpen,
  setRepayOpen,
}: Pick<
  ReturnType<typeof useFactoryEmployeeAdvancesTabState>,
  "cashAccounts" | "repayForm" | "repayMutation" | "repayOpen" | "setRepayOpen"
>) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const fmt = useDisplayUsdFormatter();
  const form = useFormDialogForm(repaymentSchema, startValues);
  return (
    <FormDialog
      open={!!repayOpen}
      onOpenChange={(open) => !open && setRepayOpen(null)}
      form={form}
      title={t("factory-payroll.recordRepayment")}
      description={
        repayOpen &&
        t("factory-payroll.advanceOfRemaining", {
          fmt: String(fmt(repayOpen.amount)),
          fmt2: String(fmt(repayOpen.remainingBalance)),
        })
      }
      resetValues={() => ({ ...startValues })}
      onSubmit={(values) => repayMutation.mutateAsync(values)}
      pending={repayMutation.isPending}
      submit={{ label: t("factory-payroll.recordRepayment"), testId: "button-confirm-repay" }}
      otherErrors="caller"
    >
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
        <FormTextField
          control={form.control}
          name="repaymentDate"
          label={t("factory-payroll.date")}
          testId="input-repay-date"
          inputProps={{ type: "date" }}
        />
        <FormNumberField
          control={form.control}
          name="amount"
          label={t("factory-payroll.amount")}
          required
          testId="input-repay-amount"
          inputProps={{ placeholder: "0.00" }}
        />
      </div>
      <FormAccountField
        control={form.control}
        name="cashAccountId"
        label={t("factory-payroll.cashAccount")}
        required
        options={cashAccounts.map((account) => ({ value: String(account.id), name: account.name }))}
        placeholder={t("factory-payroll.selectAccount")}
        testId="select-repay-cash-account"
      />
      <FormTextareaField
        control={form.control}
        name="notes"
        label={t("factory-payroll.notes")}
        testId="input-repay-notes"
        textareaProps={{ placeholder: t("factory-payroll.optionalNotes"), rows: 2 }}
      />
    </FormDialog>
  );
}
