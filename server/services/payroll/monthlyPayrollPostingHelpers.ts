import { toMoney } from "../../lib/money";
import type { ErpVoucherLine } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import type { MonthlyPayrollCalculationRow } from "./monthlySalaryCalculation";

/**
 * Build the only two accounting sides allowed by automatic ERP payroll:
 * grouped salary-expense debits and individual employee-balance credits.
 * No cash, bank, payable or factory-worker target can be emitted here.
 */
export function buildMonthlyPayrollVoucherLines(
  rows: MonthlyPayrollCalculationRow[],
  expenseAccountIdsByCode: ReadonlyMap<string, number>
): ErpVoucherLine[] {
  const expenseTotals = new Map<string, { name: string; amount: ReturnType<typeof toMoney> }>();
  for (const row of rows) {
    const current = expenseTotals.get(row.salaryExpenseAccountCode);
    expenseTotals.set(row.salaryExpenseAccountCode, {
      name: row.salaryExpenseAccountName,
      amount: (current?.amount ?? toMoney(0)).plus(toMoney(row.baseSalary)),
    });
  }

  const expenseLines = [...expenseTotals.entries()].map(([code, group]) => {
    const ledgerAccountId = expenseAccountIdsByCode.get(code);
    if (!ledgerAccountId) throw new Error(`Salary expense account ${code} was not resolved.`);
    return {
      ledgerAccountId,
      debit: group.amount,
      narration: `Salary expense - ${group.name}`,
    };
  });
  const employeeCredits = rows.map((row) => ({
    employeeId: row.employeeId,
    credit: toMoney(row.baseSalary),
    narration: `Monthly salary - ${row.employeeName}`,
  }));
  return [...expenseLines, ...employeeCredits];
}

/** Posting remains off unless the production owner explicitly sets "true". */
export function automaticMonthlyPayrollPostingEnabled(value: string | undefined): boolean {
  return value === "true";
}

/** Existing salary accounts may be classified as direct or indirect expense. */
export function isSalaryExpenseAccountType(accountType: string): boolean {
  return accountType === "Expense" || accountType === "Indirect Expense";
}
