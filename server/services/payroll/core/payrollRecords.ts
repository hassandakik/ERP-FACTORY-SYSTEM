import { findLedgerAccountByRoleName } from "../../accounting/ledgerRoleIdentity";
import { isUniqueViolation } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { eq, and, sql, inArray } from "drizzle-orm";
import { factoryWorkerAdvances, ledgerAccounts } from "@shared/schema";
import type { AttendanceStatusRow } from "../factoryPayrollGenerationPolicy";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { exactMonthlyPay, exactMonthlyPayFromAttendance } from "../../../routes/payroll/core/workerPayAmounts";

/** Find or create a ledger account by name for a company. Returns the account row.
 *  Skips soft-deleted accounts and handles race-condition unique-constraint failures.
 *  If a requested child name collides with its parent account, use a detail suffix
 *  rather than creating a self-parent hierarchy cycle. */
export async function findOrCreateLedger(
  companyId: number,
  name: string,
  accountType: string,
  opts?: { parentId?: number; subType?: string }
): Promise<{ id: number }> {
  let accountName = name;
  let existing = await findLedgerAccountByRoleName(db, companyId, accountName);

  if (existing && opts?.parentId && existing.id === opts.parentId) {
    accountName = `${name} (Detail)`;
    existing = await findLedgerAccountByRoleName(db, companyId, accountName);
  }
  if (existing) {
    // Wave 18 B: an existing account is reused as it is. This helper never retypes,
    // renames, reactivates, unhides or restores an account (it only skips
    // soft-deleted rows when looking one up); a stale type is listed by the
    // accounting integrity diagnostic and is corrected through the audited editor.
    return { id: existing.id };
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const [maxCodeRow] = await db
      .select({ maxCode: sql<number | null>`MAX(CAST(code AS INTEGER))` })
      .from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.companyId, companyId), sql`code ~ '^\\d+$'`));
    const nextCode = String((maxCodeRow?.maxCode ?? 0) + 1 + attempt);
    try {
      const insertVals: {
        companyId: number;
        code: string;
        name: string;
        accountType: string;
        active: boolean;
        isHidden: boolean;
        parentId?: number | null;
        subType?: string | null;
      } = {
        companyId,
        code: nextCode,
        name: accountName,
        accountType,
        active: true,
        isHidden: false,
      };
      applyParentAccount();
      applyAccountSubtype();
      const [created] = await db.insert(ledgerAccounts).values(insertVals).returning({ id: ledgerAccounts.id });
      return created;

      function applyAccountSubtype() {
        if (opts?.subType) insertVals.subType = opts.subType;
      }

      function applyParentAccount() {
        if (opts?.parentId) insertVals.parentId = opts.parentId;
      }
    } catch (err: unknown) {
      if (isDuplicateLedger()) {
        const nowFound = await findLedgerAccountByRoleName(db, companyId, accountName);
        if (nowFound) return nowFound;
        continue;
      }
      throw err;

      function isDuplicateLedger() {
        return isUniqueViolation(err);
      }
    }
  }
  throw new Error(`Unable to create ledger account "${name}" after multiple attempts`);
}

export function computeMonthlyPay(salary: number, startStr: string, endStr: string): number {
  return exactMonthlyPay(toMoney(salary), startStr, endStr).toNumber();
}

// Helper: Compute monthly pay from actual attendance records.
// Monthly payroll uses attendance-based calculation (Present/Late = 1 day, Half Day = 0.5 day)
// rather than calendar-day proration to match actual work performed.
export function computeMonthlyPayFromAttendance(
  baseSalary: number,
  periodStart: string,
  attendanceRows: readonly AttendanceStatusRow[]
): number {
  // Present/Late = 1 day, Half Day = 0.5, at salary / days in the month of periodStart.
  return exactMonthlyPayFromAttendance(toMoney(baseSalary), periodStart, attendanceRows).toNumber();
}

type AdvanceBalance = Pick<typeof factoryWorkerAdvances.$inferSelect, "id" | "remainingBalance">;
type PayrollTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Lock the same advances used to calculate and apply a payroll deduction. */
export async function lockPayrollAdvances(tx: PayrollTransaction, companyId: number, workerIds: number[]) {
  const byWorker = new Map<number, AdvanceBalance[]>();
  if (workerIds.length === 0) return byWorker;
  const outstanding = await tx
    .select({
      id: factoryWorkerAdvances.id,
      workerId: factoryWorkerAdvances.workerId,
      remainingBalance: factoryWorkerAdvances.remainingBalance,
    })
    .from(factoryWorkerAdvances)
    .where(
      and(
        eq(factoryWorkerAdvances.companyId, companyId),
        inArray(factoryWorkerAdvances.workerId, workerIds),
        eq(factoryWorkerAdvances.fullyPaid, false),
        eq(factoryWorkerAdvances.repaymentType, "salary_deduction")
      )
    )
    .orderBy(factoryWorkerAdvances.advanceDate, factoryWorkerAdvances.id)
    .for("update");
  for (const advance of outstanding) {
    const advances = byWorker.get(advance.workerId) ?? [];
    advances.push(advance);
    byWorker.set(advance.workerId, advances);
  }
  return byWorker;
}

export async function settleAdvancesForPayroll(
  tx: PayrollTransaction,
  outstanding: AdvanceBalance[],
  advanceAmount: string
) {
  let remaining = toMoney(advanceAmount);
  for (const adv of outstanding) {
    if (remaining.lte(0)) break;
    const bal = toMoney(adv.remainingBalance);
    const reduce = MoneyDecimal.min(bal, remaining);
    const newBal = bal.minus(reduce);
    await tx
      .update(factoryWorkerAdvances)
      .set({
        remainingBalance: newBal.toFixed(2),
        fullyPaid: newBal.lte(0),
      })
      .where(eq(factoryWorkerAdvances.id, adv.id));
    remaining = remaining.minus(reduce);
  }
}
