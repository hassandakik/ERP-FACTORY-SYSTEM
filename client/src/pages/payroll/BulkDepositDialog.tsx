import { DataTable } from "@/components/ui/data-table";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { NumericInput } from "@/components/ui/numeric-input";
import { Checkbox } from "@/components/ui/checkbox";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";
import type { PayrollEmployee } from "./payrollContracts";
import type { BulkSalaryDepositController } from "./useBulkSalaryDeposit";

interface BulkDepositProps {
  deposit: BulkSalaryDepositController;
  employeeStaff: PayrollEmployee[];
  formatAmount: (amount: number) => string;
}

const savedSalary = (emp: PayrollEmployee) => parseFloat(emp.monthlySalary || "0");
const employeeName = (emp: PayrollEmployee) => ({ firstName: String(emp.firstName), lastName: String(emp.lastName) });

/** Who is paid and how much: the amount can be changed once the employee is ticked. */
function BulkDepositEmployees({ deposit, employeeStaff, formatAmount }: BulkDepositProps) {
  const { t } = useModuleTranslation(payrollCatalog);
  const { bulkDepositSelections, bulkDepositAmounts, setBulkDepositAmounts, handleToggleEmployeeDeposit } = deposit;
  return (
    <DataTable
      maxHeight="360px"
      columns={[
        {
          id: "select",
          header: t("payroll.selectAll"),
          headerMenu: (
            <Checkbox
              checked={employeeStaff.length > 0 && employeeStaff.every((emp) => bulkDepositSelections[emp.id])}
              onCheckedChange={deposit.handleSelectAllEmployees}
              aria-label={t("payroll.selectAll")}
              data-testid="checkbox-select-all-employees"
            />
          ),
          width: "2.5rem",
          phone: "actions",
          cell: (emp) => (
            <Checkbox
              checked={bulkDepositSelections[emp.id] || false}
              onClick={(event) => event.stopPropagation()}
              onCheckedChange={() => handleToggleEmployeeDeposit(emp.id)}
              aria-label={t("payroll.select", employeeName(emp))}
              data-testid={`checkbox-deposit-employee-${emp.id}`}
            />
          ),
        },
        {
          id: "employee",
          header: t("payroll.employee2"),
          phone: "title",
          cell: (emp) => <DepositEmployeeName emp={emp} />,
        },
        {
          id: "salary",
          header: t("payroll.monthlySalary"),
          numeric: true,
          className: "font-mono",
          cell: (emp) => formatAmount(savedSalary(emp)),
        },
        {
          id: "amount",
          header: t("payroll.depositAmount"),
          align: "end",
          headerClassName: "min-w-[150px]",
          cell: (emp) => (
            <DepositAmountInput
              bulkDepositAmounts={bulkDepositAmounts}
              bulkDepositSelections={bulkDepositSelections}
              emp={emp}
              setBulkDepositAmounts={setBulkDepositAmounts}
            />
          ),
        },
        {
          id: "balance",
          header: t("payroll.currentBalance"),
          numeric: true,
          className: "font-mono text-muted-foreground",
          cell: (emp) => formatAmount(parseFloat(emp.calculatedBalance || "0")),
        },
      ]}
      rows={employeeStaff}
      rowKey={(emp) => emp.id}
      onRowClick={(emp) => handleToggleEmployeeDeposit(emp.id)}
      isRowSelected={(emp) => Boolean(bulkDepositSelections[emp.id])}
      rowProps={(emp) => ({ className: bulkDepositSelections[emp.id] ? "bg-muted/40" : undefined })}
    />
  );
}

/** Pays the monthly salary, or a changed amount, to several employees at once. */
export function BulkDepositDialog({ deposit, employeeStaff, formatAmount }: BulkDepositProps) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  const { bulkDepositForm: form, bulkDepositMutation, validSelectedEmployees } = deposit;
  const count = validSelectedEmployees.length;
  return (
    <FormDialog
      open={deposit.bulkDepositDialogOpen}
      onOpenChange={deposit.setBulkDepositDialogOpen}
      form={form}
      resetValues={() => form.getValues()}
      title={t("payroll.bulkSalaryDeposit")}
      description={t("payroll.selectEmployeesThenEdit")}
      contentClassName="max-w-4xl w-[95vw] max-h-[85vh] overflow-y-auto"
      contentTestId="dialog-bulk-deposit"
      onSubmit={() => bulkDepositMutation.mutateAsync()}
      otherErrors="caller"
      submitKey="none"
      pending={bulkDepositMutation.isPending}
      submit={{
        disabled: count === 0,
        label: t("payroll.depositEmployees", { count, count2: String(count) }),
        pendingLabel: t("payroll.processing"),
        testId: "button-confirm-bulk-deposit",
      }}
      cancel={{ label: t("payroll.cancel"), testId: "button-cancel-bulk-deposit" }}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <FormTextField
          control={form.control}
          name="bulkDepositDate"
          label={t("payroll.depositDate")}
          inputProps={{ type: "date" }}
          testId="input-bulk-deposit-date"
        />
        <FormTextField
          control={form.control}
          name="bulkDepositNotes"
          label={t("payroll.notesOptional2")}
          inputProps={{ placeholder: t("payroll.eGNovember2025") }}
          testId="input-bulk-deposit-notes"
        />
      </div>

      <BulkDepositEmployees deposit={deposit} employeeStaff={employeeStaff} formatAmount={formatAmount} />

      <div className="border-t pt-2 text-sm">
        <span className="text-muted-foreground">{t("payroll.totalDeposit")} </span>
        <span className="font-semibold font-mono">{formatAmount(deposit.bulkDepositTotal)}</span>
        <span className="text-muted-foreground ms-2">{tNode("payroll.employees2", { count })}</span>
      </div>
    </FormDialog>
  );
}

function DepositAmountInput({
  bulkDepositAmounts,
  bulkDepositSelections,
  emp,
  setBulkDepositAmounts,
}: Pick<BulkSalaryDepositController, "bulkDepositAmounts" | "bulkDepositSelections" | "setBulkDepositAmounts"> & {
  emp: PayrollEmployee;
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <NumericInput
      min="0"
      step="0.01"
      inputMode="decimal"
      value={bulkDepositAmounts[emp.id] ?? emp.monthlySalary ?? ""}
      disabled={!bulkDepositSelections[emp.id]}
      onClick={(event) => event.stopPropagation()}
      onChange={(event) => setBulkDepositAmounts((previous) => ({ ...previous, [emp.id]: event.target.value }))}
      className="ms-auto h-8 w-32 text-end font-mono"
      aria-label={t("payroll.depositAmountFor", employeeName(emp))}
      data-testid={`input-bulk-deposit-amount-${emp.id}`}
    />
  );
}

function DepositEmployeeName({ emp }: { emp: PayrollEmployee }) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <>
      <div className="font-medium">
        {emp.firstName} {emp.lastName}
      </div>
      {emp.code && <div className="text-xs text-muted-foreground">{emp.code}</div>}
      {!(savedSalary(emp) > 0) && (
        <div className="text-xs text-muted-foreground">{t("payroll.noDefaultSalarySet")}</div>
      )}
    </>
  );
}
