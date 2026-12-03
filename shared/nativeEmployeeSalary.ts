import Decimal from "decimal.js";

export type EmployeeSalaryBasis = { monthlySalary?: string | null; monthlySalaryZmw?: string | null };

/** Native contractual amount is authoritative. USD is a current-rate view, not
 * a source for reconstructing the native salary. Existing USD-only rows stay USD. */
export function currentEmployeeSalaryUsd(employee: EmployeeSalaryBasis, rate: string | number | null | undefined): string {
  if (employee.monthlySalaryZmw == null || rate == null || !new Decimal(rate).isFinite() || new Decimal(rate).lte(0))
    return employee.monthlySalary ?? "0";
  return new Decimal(employee.monthlySalaryZmw).div(rate).toFixed(2);
}

export function employeeSalaryInZmw(employee: EmployeeSalaryBasis, rate: string | number): string {
  if (employee.monthlySalaryZmw != null) return new Decimal(employee.monthlySalaryZmw).toFixed(2);
  return new Decimal(employee.monthlySalary ?? "0").times(rate).toFixed(2);
}
