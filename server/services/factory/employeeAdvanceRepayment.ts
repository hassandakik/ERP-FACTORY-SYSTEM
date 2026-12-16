/**
 * Employee advance balances.
 *
 * Both writers here change a stored balance relative to its current value, and
 * both do it so that concurrent requests cannot lose an update:
 * - a repayment locks the advance row (`FOR UPDATE`) for its read-modify-write,
 *   and the repayment row and the new balance commit together;
 * - a payroll line increments the employee's cached totals in place instead of
 *   writing back a value read earlier.
 */
import { and, eq, sql } from "drizzle-orm";
import type Decimal from "decimal.js";
import { employees } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { MoneyDecimal, moneyString, toMoney } from "../../lib/money";

export interface EmployeeAdvanceRepaymentInput {
  companyId: number;
  advanceId: number;
  amount: Decimal;
  repaymentDate: string | null | undefined;
  cashAccountId: number | null;
  notes: string | null;
}

/** Records a repayment; returns the new remaining balance, or null when the company has no such advance. */
export async function recordEmployeeAdvanceRepayment(input: EmployeeAdvanceRepaymentInput): Promise<string | null> {
  const { companyId, advanceId } = input;
  return db.transaction(async (tx) => {
    const advResult = await tx.execute(
      sql`SELECT remaining_balance, employee_id FROM employee_advances
          WHERE id = ${advanceId} AND company_id = ${companyId}
          FOR UPDATE`
    );
    const adv = advResult.rows[0] as { remaining_balance: string; employee_id: number } | undefined;
    if (!adv) return null;

    const remaining = MoneyDecimal.max(0, toMoney(adv.remaining_balance).minus(moneyString(input.amount)));
    await tx.execute(sql`
      INSERT INTO employee_advance_repayments (company_id, advance_id, employee_id, repayment_date, amount, cash_account_id, notes)
      VALUES (${companyId}, ${advanceId}, ${adv.employee_id}, ${input.repaymentDate}, ${moneyString(input.amount)}, ${input.cashAccountId}, ${input.notes})
    `);
    await tx.execute(sql`
      UPDATE employee_advances SET remaining_balance = ${moneyString(remaining)}, fully_paid = ${remaining.lessThanOrEqualTo(0)}
      WHERE id = ${advanceId} AND company_id = ${companyId}
    `);
    return moneyString(remaining);
  });
}

/** Adds a payroll line to an employee's cached balance and totals, in place. */
export async function incrementEmployeePayrollTotalsTx(
  tx: DbTransaction,
  input: { companyId: number; employeeId: number; deposit: Decimal; deduction: Decimal }
): Promise<void> {
  const { deposit, deduction } = input;
  await tx
    .update(employees)
    .set({
      currentBalance: sql`COALESCE(${employees.currentBalance}, 0) + CAST(${deposit.minus(deduction).toFixed(2)} AS numeric)`,
      totalDeposits: sql`COALESCE(${employees.totalDeposits}, 0) + CAST(${deposit.toFixed(2)} AS numeric)`,
      ...(deduction.gt(0)
        ? {
            totalWithdrawals: sql`COALESCE(${employees.totalWithdrawals}, 0) + CAST(${deduction.toFixed(2)} AS numeric)`,
          }
        : {}),
    })
    .where(and(eq(employees.id, input.employeeId), eq(employees.companyId, input.companyId)));
}
