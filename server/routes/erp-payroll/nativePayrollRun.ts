import { and, eq, inArray } from "drizzle-orm";
import { employees } from "@shared/schema";
import { nativePayrollAmounts } from "@shared/nativeEmployeeSalary";
import { db } from "../../db";
import { getExchangeRateForDate } from "../../storage/accounting/exchange-rates";
import { ZambiaVoucherRateError } from "../../services/accounting/zambiaVoucherRatePolicy";
import { MoneyDecimal } from "../../lib/money";

type Row = { employeeId: number; employeeName: string; baseSalary: string; netPay: string; deduction: string; payrollDeduction: string };

/** Freeze the contractual native salary and date-specific rate when a draft
 * is explicitly generated/updated. Never derive native from rounded USD. */
export async function snapshotNativePayrollRows<T extends Row>(companyId: number, date: string, rows: T[]) {
  const ids = [...new Set(rows.map(row => row.employeeId))];
  const masters = await db.select({ id: employees.id, native: employees.monthlySalaryZmw }).from(employees)
    .where(and(eq(employees.companyId, companyId), inArray(employees.id, ids)));
  if (masters.length !== ids.length) throw new ZambiaVoucherRateError("Payroll contains an employee outside the selected company.");
  const byId = new Map(masters.map(m => [m.id,m.native]));
  const rate = masters.some(m => m.native != null) ? (await getExchangeRateForDate(companyId, "USD", "ZMW", date))?.rate : null;
  return rows.map(row => {
    const native = byId.get(row.employeeId);
    if (native == null) return { ...row, nativeSalaryZmw: null, nativeNetPayZmw: null, salaryExchangeRate: null };
    if (!rate || !new MoneyDecimal(rate).isFinite() || new MoneyDecimal(rate).lte(0))
      throw new ZambiaVoucherRateError("Approved salary rate unavailable for payroll date.");
    const amounts = nativePayrollAmounts(native, rate, row.deduction, row.payrollDeduction);
    if (!new MoneyDecimal(row.baseSalary).eq(amounts.baseSalary) || !new MoneyDecimal(row.netPay).eq(amounts.netPay))
      throw new ZambiaVoucherRateError("Native salary or rate changed for " + row.employeeName + ". Refresh the payroll preview.");
    return { ...row, ...amounts, nativeSalaryZmw: native, salaryExchangeRate: rate };
  });
}
