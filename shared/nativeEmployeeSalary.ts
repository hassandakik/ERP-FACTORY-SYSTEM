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

/** Deduct USD-denominated advances and deductions from the native gross at
 * the run's approved rate; round only each currency's final amount. */
export function nativePayrollAmounts(nativeSalary: string, rate: string | number, deduction: string | number, payrollDeduction: string | number) {
  const gross = new Decimal(nativeSalary);
  const fx = new Decimal(rate);
  if (!fx.isFinite() || fx.lte(0)) throw new Error("Approved salary exchange rate required");
  const nativeNet = Decimal.max(0, gross.minus(new Decimal(deduction).plus(payrollDeduction).times(fx))).toDecimalPlaces(2);
  return {
    baseSalary: gross.div(fx).toFixed(2),
    netPay: nativeNet.div(fx).toFixed(2),
    nativeNetPayZmw: nativeNet.toFixed(2),
  };
}
