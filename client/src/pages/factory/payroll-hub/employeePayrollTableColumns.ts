import type { DataTableColumnInput } from "@/components/ui/data-table";
import type { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { factoryPayrollText } from "@/i18n/catalog/factory-payroll";
import { sumRows } from "@/lib/sumRows";
import type { useFactoryEmployeePayrollTabState } from "./useFactoryEmployeePayrollTabState";

export type EmployeeRow = ReturnType<typeof useFactoryEmployeePayrollTabState>["employees"][number];

export function payrollColumns(money: ReturnType<typeof useDisplayUsdFormatter>): DataTableColumnInput<EmployeeRow>[] {
  return [
    {
      id: "employee",
      header: factoryPayrollText("factory-payroll.employee"),
      value: (employee) => [employee.firstName, employee.lastName].filter(Boolean).join(" "),
      phone: "title",
    },
    { id: "code", header: factoryPayrollText("factory-payroll.code"), value: (employee) => employee.code || "—" },
    {
      id: "department",
      header: factoryPayrollText("factory-payroll.department"),
      value: (employee) => employee.department || factoryPayrollText("factory-payroll.noDepartment"),
    },
    {
      id: "salary",
      header: factoryPayrollText("factory-payroll.monthlySalary"),
      numeric: true,
      cell: (employee) => money(employee.monthlySalary),
      total: (rows) => money(sumRows(rows, (employee) => employee.monthlySalary)),
    },
    {
      id: "balance",
      header: factoryPayrollText("factory-payroll.balance"),
      numeric: true,
      cell: (employee) => money(employee.currentBalance),
      total: (rows) => money(sumRows(rows, (employee) => employee.currentBalance)),
    },
  ];
}
