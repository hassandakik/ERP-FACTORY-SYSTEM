import { ArrowDownCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { factoryPayrollCatalog, FactoryPayrollMessage } from "@/i18n/catalog/factory-payroll";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { formatFixed } from "@/lib/format";
import { sumRows } from "@/lib/sumRows";
import type { useFactoryEmployeeWithdrawalsTabState } from "./useFactoryEmployeeWithdrawalsTabState";

type WithdrawalsState = ReturnType<typeof useFactoryEmployeeWithdrawalsTabState>;

const EMPLOYEE_TO_BALANCE_COLUMNS: DataTableColumn<WithdrawalsState["employees"][number]>[] = [
  {
    id: "employee",
    header: <FactoryPayrollMessage k="factory-payroll.employee" />,
    phone: "title",
    className: "font-medium",
    cell: (employee) => `${employee.firstName} ${employee.lastName}`,
  },
  {
    id: "code",
    header: <FactoryPayrollMessage k="factory-payroll.code" />,
    className: "text-muted-foreground",
    cell: (employee) => employee.code || "—",
  },
  {
    id: "balance",
    header: <FactoryPayrollMessage k="factory-payroll.balance" />,
    numeric: true,
    className: (employee) =>
      parseFloat(employee.currentBalance || "0") < 0 ? "font-mono text-destructive-soft-foreground" : "font-mono",
    cell: (employee) => formatFixed(employee.currentBalance),
    total: (rows) => formatFixed(sumRows(rows, (employee) => employee.currentBalance)),
  },
];

/** Every listed employee's balance. An incomplete directory shows no total. */
export function EmployeeBalances({
  employees,
  listComplete,
  recordChanges,
  setSingleForm,
  setSingleOpen,
}: Pick<WithdrawalsState, "employees" | "listComplete" | "recordChanges" | "setSingleForm" | "setSingleOpen">) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <DataTable
      rows={employees}
      totalRows={listComplete ? undefined : null}
      rowKey={(employee) => employee.id}
      rowProps={(employee) => ({ "data-testid": `row-employee-${employee.id}` })}
      emptyMessage={t("factory-payroll.noMatchingEmployees")}
      columns={[
        ...EMPLOYEE_TO_BALANCE_COLUMNS,
        recordChanges.allowed && {
          id: "actions",
          header: <span className="sr-only">{t("factory-payroll.actions")}</span>,
          phone: "actions",
          cell: (employee) => (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setSingleForm((form) => ({ ...form, employeeId: String(employee.id) }));
                setSingleOpen(true);
              }}
              data-testid={`button-withdraw-${employee.id}`}
            >
              <ArrowDownCircle className="h-3 w-3 me-1" /> {t("factory-payroll.withdraw")}
            </Button>
          ),
        },
      ]}
    />
  );
}
