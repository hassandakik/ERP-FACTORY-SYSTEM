import type Decimal from "decimal.js";
import type { employees } from "@shared/schema";
import { defined } from "@shared/defined";
import { MoneyDecimal, type MoneyInput } from "../../lib/money";
import { ZambiaVoucherRateError } from "../../services/accounting/zambia/zambiaVoucherRatePolicy";

/**
 * Converts each payment to the posting currency: a native-salary payment uses
 * the worker's contractual ZMW salary; other amounts follow the payment rate.
 * Every payment must stay positive.
 */
export function applyPaymentCurrency(input: {
  parsedPayments: { employeeId: number; amount: Decimal; useNativeSalary: boolean }[];
  ownEmployees: Pick<typeof employees.$inferSelect, "id" | "monthlySalaryZmw">[];
  nativeInput: boolean;
  salaryRate: MoneyInput;
  fxRate: MoneyInput;
}): void {
  const { parsedPayments, ownEmployees, nativeInput, salaryRate, fxRate } = input;
  for (const p of parsedPayments) {
    if (p.useNativeSalary) {
      const salary = ownEmployees.find((e) => e.id === p.employeeId)?.monthlySalaryZmw;
      if (salary == null) throw new ZambiaVoucherRateError("Native salary changed. Reload payroll before paying.");
      const native = new MoneyDecimal(salary);
      p.amount = nativeInput ? native : native.div(defined(salaryRate, "salary exchange rate")).toDecimalPlaces(2);
    } else if (nativeInput) p.amount = p.amount.times(defined(fxRate, "payment exchange rate")).toDecimalPlaces(2);
    if (p.amount.lte(0)) throw new ZambiaVoucherRateError("Payroll payment must be positive.");
  }
}
