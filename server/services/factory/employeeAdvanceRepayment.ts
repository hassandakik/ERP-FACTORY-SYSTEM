/**
 * Employee advance balances.
 *
 * Both writers here change a stored balance relative to its current value, and
 * both do it so that concurrent requests cannot lose an update:
 * - a repayment locks the advance row (`FOR UPDATE`) for its read-modify-write,
 *   and the repayment row, its Receipt voucher and the new balance commit
 *   together;
 * - a payroll line increments the employee's cached totals in place instead of
 *   writing back a value read earlier.
 *
 * A cash repayment posts Dr the cash account / Cr the employee. An advance
 * recorded before advances posted vouchers never debited the employee, so its
 * repayment credits Payroll Deduction Recovery instead, as payroll recovers it.
 */
import { and, eq, sql } from "drizzle-orm";
import type Decimal from "decimal.js";
import { employees } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import type { PostingActor } from "../accounting/centralPostingEngine";
import { resultRows } from "../../lib/queryResult";
import { moneyString, toMoney } from "../../lib/money";
import { postFactoryVoucherTx, type FactoryVoucherLine } from "./factory-voucher-posting/factoryVoucherPosting";
import {
  isCompanyCashAccountTx,
  payrollDeductionRecoveryAccountTx,
  type EmployeeAdvanceRefusal,
} from "./employeeAdvancePosting";

export const EMPLOYEE_ADVANCE_REPAYMENT_SOURCE = "factory-employee-advance-repayment";

export interface EmployeeAdvanceRepaymentInput {
  companyId: number;
  advanceId: number;
  amount: Decimal;
  repaymentDate: string;
  /** The ledger account the cash went into; required. */
  cashAccountId: number | null;
  notes: string | null;
  /** The request's retry identity: a resend records nothing more. */
  requestId: string;
  actor: PostingActor;
}

type LockedAdvance = {
  remaining_balance: string;
  employee_id: number;
  voucher_id: number | null;
};

/** The credit line: the employee for an advance with a voucher, else Payroll Deduction Recovery. */
async function repaymentCreditLineTx(
  tx: DbTransaction,
  companyId: number,
  advance: LockedAdvance,
  amount: Decimal
): Promise<FactoryVoucherLine> {
  if (advance.voucher_id !== null) return { employeeId: advance.employee_id, credit: amount };
  const recovery = await payrollDeductionRecoveryAccountTx(tx, companyId);
  return { ledgerAccountId: recovery.id, credit: amount };
}

/** Thrown inside the transaction so the voucher posted for a refused repayment rolls back. */
class RepaymentRefused extends Error {
  constructor(readonly refusal: EmployeeAdvanceRefusal) {
    super(refusal.message);
  }
}

/**
 * Records a cash repayment with its Receipt voucher; returns the new remaining
 * balance, null when the company has no such advance, or a refusal.
 */
export async function recordEmployeeAdvanceRepayment(
  input: EmployeeAdvanceRepaymentInput
): Promise<string | null | EmployeeAdvanceRefusal> {
  try {
    return await recordRepaymentTx(input);
  } catch (err) {
    if (err instanceof RepaymentRefused) return err.refusal;
    throw err;
  }
}

function recordRepaymentTx(input: EmployeeAdvanceRepaymentInput): Promise<string | null | EmployeeAdvanceRefusal> {
  const { companyId, advanceId, amount, cashAccountId } = input;
  return db.transaction(async (tx) => {
    const [advance] = resultRows<LockedAdvance>(
      await tx.execute(sql`
        SELECT remaining_balance, employee_id, voucher_id FROM employee_advances
         WHERE id = ${advanceId} AND company_id = ${companyId}
         FOR UPDATE
      `)
    );
    if (!advance) return null;
    if (cashAccountId === null) return { status: 400, message: "Cash account is required" } as const;
    if (!(await isCompanyCashAccountTx(tx, companyId, cashAccountId))) {
      return { status: 400, message: "Cash account not found" } as const;
    }
    const bal = toMoney(advance.remaining_balance);

    const narration = `Advance repayment #${advanceId}`;
    const credit = await repaymentCreditLineTx(tx, companyId, advance, amount);
    const { voucher, replayed } = await postFactoryVoucherTx(tx, {
      companyId,
      voucherType: "Receipt",
      voucherDate: input.repaymentDate,
      description: input.notes || narration,
      sourceModule: "FACTORY",
      source: { sourceType: EMPLOYEE_ADVANCE_REPAYMENT_SOURCE, sourceId: input.requestId, phase: "voucher" },
      actor: input.actor,
      lines: [
        { ledgerAccountId: cashAccountId, debit: amount, narration },
        { ...credit, narration },
      ],
    });
    if (replayed) return moneyString(bal);
    if (amount.gt(bal)) {
      throw new RepaymentRefused({
        status: 400,
        message: `Repayment ($${amount.toFixed(2)}) exceeds remaining balance ($${bal.toFixed(2)})`,
      });
    }

    const remaining = bal.minus(amount);
    await tx.execute(sql`
      INSERT INTO employee_advance_repayments
        (company_id, advance_id, employee_id, repayment_date, amount, cash_account_id, notes, voucher_id)
      VALUES (${companyId}, ${advanceId}, ${advance.employee_id}, ${input.repaymentDate}, ${moneyString(amount)},
              ${cashAccountId}, ${input.notes}, ${voucher.id})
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
