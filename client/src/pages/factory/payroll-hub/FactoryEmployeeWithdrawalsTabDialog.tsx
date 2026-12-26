// Extracted from ./FactoryEmployeeWithdrawalsTab.tsx
import { z } from "zod";
import { FormAccountField } from "@/components/form-dialog/FormAccountField";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import {
  FormNumberField,
  FormSelectField,
  FormTextareaField,
  FormTextField,
} from "@/components/form-dialog/FormDialogFields";
import { numberText, requiredChoice, requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { formatFixed } from "@/lib/format";
import type { useFactoryEmployeeWithdrawalsTabState } from "./useFactoryEmployeeWithdrawalsTabState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

type WithdrawalsState = ReturnType<typeof useFactoryEmployeeWithdrawalsTabState>;

const withdrawalSchema = z.object({
  employeeId: requiredChoice(),
  amount: numberText({ positive: true }),
  date: requiredText(),
  cashAccountId: requiredChoice(),
  notes: z.string(),
});

/** The page keeps the starting values in `singleForm` (the row button presets the employee). */
export function FactoryEmployeeWithdrawalsTabDialog({
  cashAccounts,
  employees,
  setSingleOpen,
  singleForm: startValues,
  singleMutation,
  singleOpen,
  wrapAdminAction,
}: Pick<
  WithdrawalsState,
  "cashAccounts" | "employees" | "setSingleOpen" | "singleForm" | "singleMutation" | "singleOpen" | "wrapAdminAction"
>) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const form = useFormDialogForm(withdrawalSchema, startValues);
  const employeeId = form.watch("employeeId");
  const selectedEmp = employees.find((employee) => String(employee.id) === employeeId);
  return (
    <FormDialog
      open={singleOpen}
      onOpenChange={setSingleOpen}
      form={form}
      title={t("factory-payroll.withdrawSingleEmployee")}
      description={t("factory-payroll.recordACashWithdrawal")}
      resetValues={() => ({ ...startValues })}
      onSubmit={(values) =>
        wrapAdminAction(() => singleMutation.mutate(values), t("factory-payroll.recordWithdrawal2"))
      }
      pending={singleMutation.isPending}
      submitLabel={t("factory-payroll.recordWithdrawal2")}
      otherErrors="caller"
      submitTestId="button-confirm-single-withdraw"
    >
      <FormSelectField
        control={form.control}
        name="employeeId"
        label={t("factory-payroll.employee")}
        required
        testId="select-single-employee"
        placeholder={t("factory-payroll.selectEmployee")}
        description={selectedEmp && <EmployeeBalance selectedEmp={selectedEmp} />}
        options={employees.map((e) => ({
          value: String(e.id),
          label: [e.firstName, e.lastName, e.code && `(${e.code})`].filter(Boolean).join(" "),
        }))}
      />
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
        <FormTextField
          control={form.control}
          name="date"
          label={t("factory-payroll.date")}
          required
          testId="input-withdraw-date"
          inputProps={{ type: "date" }}
        />
        <FormNumberField
          control={form.control}
          name="amount"
          label={t("factory-payroll.amount")}
          required
          testId="input-withdraw-amount"
          inputProps={{ placeholder: "0.00", min: "0", step: "0.01" }}
        />
      </div>
      <FormAccountField
        control={form.control}
        name="cashAccountId"
        label={t("factory-payroll.cashAccount")}
        required
        options={cashAccounts.map((account) => ({ value: String(account.id), name: account.name }))}
        placeholder={t("factory-payroll.selectAccount")}
        testId="select-cash-account"
      />
      <FormTextareaField
        control={form.control}
        name="notes"
        label={t("factory-payroll.notesOptional")}
        testId="input-withdraw-notes"
        textareaProps={{ placeholder: t("factory-payroll.optionalNotes3"), rows: 2 }}
      />
    </FormDialog>
  );
}

function EmployeeBalance({ selectedEmp }: { selectedEmp: WithdrawalsState["employees"][number] }) {
  const { tNode } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <>
      {tNode("factory-payroll.currentBalance", {
        currentBalance: (
          <span className={parseFloat(selectedEmp.currentBalance || "0") < 0 ? "text-destructive-soft-foreground" : ""}>
            {formatFixed(selectedEmp.currentBalance)}
          </span>
        ),
      })}
    </>
  );
}
