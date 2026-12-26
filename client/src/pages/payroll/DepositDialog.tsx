import type { UseFormReturn } from "react-hook-form";
import type { Employee } from "@shared/schema";
import type { PayrollMutation } from "./payrollContracts";
import type { DepositFormData } from "./payrollSchemas";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextareaField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { MoneyInput } from "@/components/ui/decimal-input";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export interface DepositDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedEmployee: Employee | null;
  form: UseFormReturn<DepositFormData>;
  mutation: PayrollMutation<DepositFormData>;
}

export function DepositDialog({ open, onOpenChange, selectedEmployee, form, mutation }: DepositDialogProps) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      title={t("payroll.depositSalary")}
      description={
        <>
          {tNode("payroll.addSalarySBalance", {
            firstName: selectedEmployee?.firstName,
            lastName: selectedEmployee?.lastName,
          })}
        </>
      }
      // The page fills the form (the monthly salary) before it opens the dialog.
      resetValues={() => form.getValues()}
      onSubmit={(data) => mutation.mutateAsync(data)}
      pending={mutation.isPending}
      submitLabel={t("payroll.deposit")}
      pendingLabel={t("payroll.processing2")}
      otherErrors="caller"
      contentTestId="dialog-deposit"
      submitTestId="button-submit-deposit"
      cancelTestId="button-cancel-deposit"
    >
      <FormField
        control={form.control}
        name="amount"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("payroll.amount")}</FormLabel>
            <FormControl>
              <MoneyInput step="0.01" placeholder="0.00" {...field} data-testid="input-deposit-amount" />
            </FormControl>
            <FormMessage data-i18n-ui="" />
          </FormItem>
        )}
      />
      <FormTextField
        control={form.control}
        name="date"
        label={t("payroll.date")}
        testId="input-deposit-date"
        inputProps={{ type: "date" }}
      />
      <FormTextareaField
        control={form.control}
        name="notes"
        label={t("payroll.notesOptional")}
        testId="input-deposit-notes"
        textareaProps={{ placeholder: t("payroll.additionalNotes") }}
      />
    </FormDialog>
  );
}
