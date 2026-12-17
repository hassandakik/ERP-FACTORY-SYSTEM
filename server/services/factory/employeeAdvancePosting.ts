/**
 * Accounting for factory employee advances.
 *
 * - Giving an advance posts a Payment voucher: Dr the employee, Cr the cash
 *   account it was paid from. The advance row keeps the voucher.
 * - Deleting an advance retires its voucher and the vouchers of its cash
 *   repayments (voucherRetirement), together with the rows.
 * - Payroll recovers outstanding advances oldest first. The part of a deduction
 *   that recovers a posted advance needs no entry of its own (the employee was
 *   debited when the advance was paid); the rest stays a deduction (Dr employee
 *   / Cr Payroll Deduction Recovery), as advances recorded before vouchers were.
 */
import type Decimal from "decimal.js";
import { and, eq, sql } from "drizzle-orm";
import { employees, ledgerAccounts } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import type { PostingActor } from "../accounting/centralPostingEngine";
import { retireVouchersTx } from "../accounting/voucher-retirement/voucherRetirement";
import type { VoucherRetirementActor } from "../accounting/voucher-retirement/voucherRetirementHelpers";
import { resultRows } from "../../lib/queryResult";
import { MoneyDecimal, moneyString, toMoney } from "../../lib/money";
import { postFactoryVoucherTx } from "./factory-voucher-posting/factoryVoucherPosting";

export const EMPLOYEE_ADVANCE_SOURCE = "factory-employee-advance";

export interface EmployeeAdvanceRefusal {
  status: 400 | 404;
  message: string;
}

/** True when the ledger account is one of the company's active accounts. */
export async function isCompanyCashAccountTx(tx: DbTransaction, companyId: number, ledgerAccountId: number) {
  const [account] = await tx
    .select({ id: ledgerAccounts.id })
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.id, ledgerAccountId),
        eq(ledgerAccounts.companyId, companyId),
        eq(ledgerAccounts.active, true)
      )
    );
  return Boolean(account);
}

/** The company's PAYROLL_DEDUCTION_RECOVERY income account, created on first use. */
export async function payrollDeductionRecoveryAccountTx(tx: DbTransaction, companyId: number) {
  const [existing] = await tx
    .select()
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.code, "PAYROLL_DEDUCTION_RECOVERY")));
  if (existing) return existing;
  const [created] = await tx
    .insert(ledgerAccounts)
    .values({
      companyId,
      code: "PAYROLL_DEDUCTION_RECOVERY",
      name: "Payroll Deduction Recovery",
      accountType: "Indirect Income",
      openingBalance: "0",
      active: true,
    })
    .returning();
  return created;
}

export interface CreateEmployeeAdvanceInput {
  companyId: number;
  employeeId: number;
  advanceDate: string;
  amount: Decimal;
  /** The ledger account the advance was paid from; required. */
  cashAccountId: number | null;
  notes: string | null;
  /** The request's retry identity: a resend returns the advance it created. */
  requestId: string;
  actor: PostingActor;
}

/** Records an advance and posts its Payment voucher in one transaction. */
export async function createEmployeeAdvance(
  input: CreateEmployeeAdvanceInput
): Promise<EmployeeAdvanceRefusal | { advance: Record<string, unknown> }> {
  const { companyId, employeeId, cashAccountId, amount } = input;
  return db.transaction(async (tx) => {
    const [employee] = await tx
      .select({ firstName: employees.firstName, lastName: employees.lastName })
      .from(employees)
      .where(and(eq(employees.id, employeeId), eq(employees.companyId, companyId)));
    if (!employee) return { status: 404, message: "Employee not found" } as const;
    if (cashAccountId === null) return { status: 400, message: "Cash account is required" } as const;
    if (!(await isCompanyCashAccountTx(tx, companyId, cashAccountId))) {
      return { status: 400, message: "Cash account not found" } as const;
    }

    const label = `Advance to ${employee.firstName} ${employee.lastName}`;
    const { voucher, replayed } = await postFactoryVoucherTx(tx, {
      companyId,
      voucherType: "Payment",
      voucherDate: input.advanceDate,
      description: input.notes || label,
      sourceModule: "FACTORY",
      source: { sourceType: EMPLOYEE_ADVANCE_SOURCE, sourceId: input.requestId, phase: "voucher" },
      actor: input.actor,
      lines: [
        { employeeId, debit: amount, narration: label },
        { ledgerAccountId: cashAccountId, credit: amount, narration: label },
      ],
    });
    if (replayed) {
      const [existing] = resultRows<Record<string, unknown>>(
        await tx.execute(
          sql`SELECT * FROM employee_advances WHERE company_id = ${companyId} AND voucher_id = ${voucher.id}`
        )
      );
      if (existing) return { advance: existing };
    }
    const [advance] = resultRows<Record<string, unknown>>(
      await tx.execute(sql`
        INSERT INTO employee_advances
          (company_id, employee_id, advance_date, amount, remaining_balance, cash_account_id, notes, fully_paid, voucher_id)
        VALUES (${companyId}, ${employeeId}, ${input.advanceDate}, ${moneyString(amount)}, ${moneyString(amount)},
                ${cashAccountId}, ${input.notes}, false, ${voucher.id})
        RETURNING *
      `)
    );
    return { advance };
  });
}

/**
 * Deletes an advance with its repayments, retiring its voucher and its cash
 * repayments' vouchers. Returns false when the company has no such advance.
 */
export async function deleteEmployeeAdvance(input: {
  companyId: number;
  advanceId: number;
  actor: VoucherRetirementActor;
}): Promise<boolean> {
  const { companyId, advanceId } = input;
  return db.transaction(async (tx) => {
    const [advance] = resultRows<{ voucher_id: number | null }>(
      await tx.execute(sql`
        SELECT voucher_id FROM employee_advances WHERE id = ${advanceId} AND company_id = ${companyId} FOR UPDATE
      `)
    );
    if (!advance) return false;
    const repayments = resultRows<{ voucher_id: number | null }>(
      await tx.execute(sql`
        SELECT voucher_id FROM employee_advance_repayments WHERE advance_id = ${advanceId} AND company_id = ${companyId}
      `)
    );
    await tx.execute(
      sql`DELETE FROM employee_advance_repayments WHERE advance_id = ${advanceId} AND company_id = ${companyId}`
    );
    await tx.execute(sql`DELETE FROM employee_advances WHERE id = ${advanceId} AND company_id = ${companyId}`);
    await retireVouchersTx(tx, {
      companyId,
      voucherIds: [advance.voucher_id, ...repayments.map((row) => row.voucher_id)],
      reason: "Employee advance deleted",
      actor: input.actor,
    });
    return true;
  });
}

export interface AdvanceRecovery {
  advanceId: number;
  amount: Decimal;
  remaining: Decimal;
  /** The advance has a voucher (Dr employee), so its recovery needs no entry. */
  posted: boolean;
}

/**
 * Locks the employee's outstanding advances and spreads a payroll deduction
 * over them, oldest first. Nothing is written.
 */
export async function planAdvanceRecoveriesTx(
  tx: DbTransaction,
  input: { companyId: number; employeeId: number; deduction: Decimal }
): Promise<{ recoveries: AdvanceRecovery[]; postedTotal: Decimal }> {
  const outstanding = resultRows<{ id: number; remaining_balance: string; voucher_id: number | null }>(
    await tx.execute(sql`
      SELECT id, remaining_balance, voucher_id FROM employee_advances
       WHERE company_id = ${input.companyId} AND employee_id = ${input.employeeId} AND fully_paid = false
       ORDER BY advance_date ASC, id ASC
       FOR UPDATE
    `)
  );
  const recoveries: AdvanceRecovery[] = [];
  let left = input.deduction;
  for (const advance of outstanding) {
    const balance = toMoney(advance.remaining_balance);
    if (left.lte(0.001)) break;
    if (balance.lte(0)) continue;
    const amount = MoneyDecimal.min(left, balance);
    recoveries.push({
      advanceId: advance.id,
      amount,
      remaining: MoneyDecimal.max(0, balance.minus(amount)),
      posted: advance.voucher_id !== null,
    });
    left = left.minus(amount);
  }
  const postedTotal = recoveries
    .filter((recovery) => recovery.posted)
    .reduce((sum, recovery) => sum.plus(recovery.amount), new MoneyDecimal(0));
  return { recoveries, postedTotal };
}

/** Writes the planned recoveries: one repayment row each and the advance's new balance. */
export async function applyAdvanceRecoveriesTx(
  tx: DbTransaction,
  input: { companyId: number; employeeId: number; date: string; voucherNumber: string; recoveries: AdvanceRecovery[] }
): Promise<void> {
  const { companyId } = input;
  for (const recovery of input.recoveries) {
    await tx.execute(sql`
      INSERT INTO employee_advance_repayments (company_id, advance_id, employee_id, repayment_date, amount, cash_account_id, notes)
      VALUES (${companyId}, ${recovery.advanceId}, ${input.employeeId}, ${input.date}, ${recovery.amount.toFixed(2)}, NULL,
              ${`Payroll deduction — ${input.voucherNumber}`})
    `);
    await tx.execute(sql`
      UPDATE employee_advances
         SET remaining_balance = ${recovery.remaining.toFixed(2)}, fully_paid = ${recovery.remaining.lte(0.01)}
       WHERE id = ${recovery.advanceId} AND company_id = ${companyId}
    `);
  }
}
