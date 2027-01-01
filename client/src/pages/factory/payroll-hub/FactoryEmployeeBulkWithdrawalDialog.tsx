/** One withdrawal per employee from the same cash account, saved together. */
import type { UseFormReturn } from "react-hook-form";
import { z } from "zod";

import { FormAccountField } from "@/components/form-dialog/FormAccountField";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextareaField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { Badge } from "@/components/ui/badge";
import { NumericInput } from "@/components/ui/numeric-input";
import { Separator } from "@/components/ui/separator";
import { formatFixed } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";
import {
  emptyBulkWithdrawal,
  type useFactoryEmployeeWithdrawalsTabState,
} from "./useFactoryEmployeeWithdrawalsTabState";

type WithdrawalsState = ReturnType<typeof useFactoryEmployeeWithdrawalsTabState>;

const bulkWithdrawalSchema = z.object({
  date: z.string(),
  cashAccountId: requiredChoice(),
  notes: z.string(),
  amounts: z.record(z.string(), z.string()),
});

export function FactoryEmployeeBulkWithdrawalDialog({
  bulkMutation,
  bulkOpen,
  cashAccounts,
  employees,
  setBulkOpen,
  wrapAdminAction,
}: Pick<
  WithdrawalsState,
  "bulkMutation" | "bulkOpen" | "cashAccounts" | "employees" | "setBulkOpen" | "wrapAdminAction"
>) {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  const form = useFormDialogForm(bulkWithdrawalSchema, emptyBulkWithdrawal());
  const amounts = form.watch("amounts");
  const bulkTotal = Object.values(amounts).reduce((sum, amount) => sum + (parseFloat(amount) || 0), 0);
  return (
    <FormDialog
      open={bulkOpen}
      onOpenChange={setBulkOpen}
      form={form}
      title={t("factory-payroll.bulkWithdrawalAllEmployees")}
      description={t("factory-payroll.enterWithdrawalAmountsFor")}
      resetValues={emptyBulkWithdrawal}
      onSubmit={(values) =>
        wrapAdminAction(() => bulkMutation.mutate(values), t("factory-payroll.recordBulkWithdrawal"))
      }
      pending={bulkMutation.isPending}
      submit={{
        disabled: bulkTotal <= 0,
        label: tNode("factory-payroll.recordWithdrawal", { bulkTotal: formatFixed(bulkTotal) }),
        testId: "button-confirm-bulk-withdraw",
      }}
      submitKey="none"
      otherErrors="caller"
      contentClassName="max-w-2xl max-h-[90vh] overflow-y-auto"
    >
      <div className="grid grid-cols-2 gap-3">
        <FormTextField
          control={form.control}
          name="date"
          label={t("factory-payroll.date")}
          testId="input-bulk-date"
          inputProps={{ type: "date" }}
        />
        <FormAccountField
          control={form.control}
          name="cashAccountId"
          label={t("factory-payroll.cashAccount")}
          required
          options={cashAccounts.map((account) => ({ value: String(account.id), name: account.name }))}
          placeholder={t("factory-payroll.selectAccount")}
          testId="select-bulk-cash-account"
        />
      </div>
      <FormTextareaField
        control={form.control}
        name="notes"
        label={t("factory-payroll.notesOptional")}
        testId="input-bulk-notes"
        textareaProps={{ placeholder: t("factory-payroll.optionalNotesForAll"), rows: 2 }}
      />
      <Separator />
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium">{t("factory-payroll.employeeAmounts")}</p>
          <Badge variant="outline">{tNode("factory-payroll.total2", { bulkTotal: formatFixed(bulkTotal) })}</Badge>
        </div>
        <EmployeeAmountRows employees={employees} form={form} />
      </div>
    </FormDialog>
  );
}

function EmployeeAmountRows({
  employees,
  form,
}: Pick<WithdrawalsState, "employees"> & { form: UseFormReturn<z.infer<typeof bulkWithdrawalSchema>> }) {
  const amounts = form.watch("amounts");
  const setAmount = (id: number, amount: string) =>
    form.setValue("amounts", { ...form.getValues("amounts"), [id]: amount }, { shouldDirty: true });
  return employees.map((emp) => (
    <EmployeeAmountRow key={emp.id} emp={emp} amount={amounts[emp.id] || ""} onAmountChange={setAmount} />
  ));
}

function EmployeeAmountRow({
  emp,
  amount,
  onAmountChange,
}: {
  emp: WithdrawalsState["employees"][number];
  amount: string;
  onAmountChange: (id: number, amount: string) => void;
}) {
  const { tNode } = useModuleTranslation(factoryPayrollCatalog);
  const name = `${emp.firstName} ${emp.lastName}`;
  return (
    <div className="flex items-center gap-3">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{name}</p>
        <p className="text-xs text-muted-foreground">
          {tNode("factory-payroll.balance2", { currentBalance: formatFixed(emp.currentBalance) })}
        </p>
      </div>
      <NumericInput
        placeholder="0.00"
        min="0"
        step="0.01"
        className="w-28 text-end"
        aria-label={name}
        value={amount}
        onChange={(event) => onAmountChange(emp.id, event.target.value)}
        data-testid={`input-bulk-amount-${emp.id}`}
      />
    </div>
  );
}
