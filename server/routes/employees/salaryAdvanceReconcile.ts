/**
 * Recomputes every salary advance balance of a company from its recorded
 * deduction rows: payroll, manual and dated correction rows, each linked to
 * its source (migration 0078). The same rows drive dated Net Position.
 *
 * The former pass added the paid payroll item totals on top of deduction rows
 * that payroll had already recorded, so it deducted payroll amounts twice.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import type Decimal from "decimal.js";

import { db, type DbTransaction } from "../../db";
import { MoneyDecimal, toMoney } from "../../lib/money";
import { sourceRefuse } from "../../services/accounting/managementSourceRevisions";
import { readDeductionReviewQueue } from "../../services/payroll/advanceDeductionSources";
import { salaryAdvanceDeductions, salaryAdvances } from "@shared/schema";

/** An advance is paid off only when nothing is left at cents. */
export function isPaidOff(remaining: Decimal): boolean {
  return !remaining.toDecimalPlaces(2).greaterThan(0);
}

type AdvanceRow = typeof salaryAdvances.$inferSelect;

function deductionTotalsByAdvance(deductions: (typeof salaryAdvanceDeductions.$inferSelect)[]) {
  const totals = new Map<number, Decimal>();
  for (const d of deductions) {
    totals.set(
      d.salaryAdvanceId,
      (totals.get(d.salaryAdvanceId) ?? new MoneyDecimal(0)).plus(toMoney(d.deductionAmount))
    );
  }
  return totals;
}

async function assertDeductionReviewComplete(tx: DbTransaction, companyId: number) {
  const queue = await readDeductionReviewQueue(tx, companyId);
  if (queue.unlinked.length && queue.shortfalls.length) {
    sourceRefuse(
      `${queue.unlinked.length} historical advance deduction(s) are not attributed and ${queue.shortfalls.length} paid payroll item(s) are not fully linked. Resolve them in the advance deduction review before reconciling.`
    );
  }
}

/** Bring one advance's stored balance in line with its recorded deduction
 * rows; returns whether it had to be corrected. */
async function reconcileAdvanceBalanceTx(
  tx: DbTransaction,
  companyId: number,
  a: AdvanceRow,
  totals: Map<number, Decimal>
) {
  const remaining = toMoney(a.amount).minus(totals.get(a.id) ?? 0);
  if (remaining.lt(0) || remaining.gt(a.amount)) {
    sourceRefuse("Recorded advance deductions exceed the original advance or have an invalid balance.");
  }
  if (remaining.eq(a.remainingBalance) && a.fullyPaid === isPaidOff(remaining)) return false;
  await tx
    .update(salaryAdvances)
    .set({ remainingBalance: remaining.toFixed(2), fullyPaid: isPaidOff(remaining) })
    .where(and(eq(salaryAdvances.companyId, companyId), eq(salaryAdvances.id, a.id)));
  return true;
}

/** Returns how many advances were corrected. */
export async function reconcileSalaryAdvanceBalances(companyId: number): Promise<number> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock_shared(74122,${companyId})`);
    const advances = await tx
      .select()
      .from(salaryAdvances)
      .where(eq(salaryAdvances.companyId, companyId))
      .orderBy(salaryAdvances.id)
      .for("update");
    if (!advances.length) return 0;
    const deductions = await tx
      .select()
      .from(salaryAdvanceDeductions)
      .where(
        inArray(
          salaryAdvanceDeductions.salaryAdvanceId,
          advances.map((a) => a.id)
        )
      )
      .orderBy(salaryAdvanceDeductions.id);
    const totals = deductionTotalsByAdvance(deductions);
    // Missing or ambiguous allocation evidence is resolved by review, never by
    // re-deducting paid payroll item totals or guessing by payroll month.
    await assertDeductionReviewComplete(tx, companyId);
    let fixed = 0;
    for (const a of advances) if (await reconcileAdvanceBalanceTx(tx, companyId, a, totals)) fixed++;
    return fixed;
  });
}
