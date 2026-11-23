// Extracted from ./apply.ts
import { propertyMonthlyLedger } from "../../../shared/schema";
import { eq, sql } from "drizzle-orm";
import { ApplySnapshot } from "./_helpers";
import type Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../lib/money";
import { resultRows } from "../../lib/queryResult";
import type { DbTransaction } from "../../db";

export async function handlePostAdminRepairBalancesApplyStep1(
  tx: DbTransaction,
  companyId: number,
  snapshot: ApplySnapshot
) {
  // Re-run scan to get current state
  // ── 1. Fix ledger drift ───────────────────────────────────────────────
  const allLedger = await tx.select().from(propertyMonthlyLedger).where(eq(propertyMonthlyLedger.companyId, companyId));
  const pmtSumsRows = await tx.execute(sql`
            SELECT ledger_row_id, COALESCE(SUM(amount::numeric), 0) AS total_paid
            FROM property_payments WHERE company_id = ${companyId} AND ledger_row_id IS NOT NULL
            GROUP BY ledger_row_id
          `);
  // Phase 22 (B), PE13: exact decimals (the sums were floats).
  const pmtMap = new Map<number, Decimal>();
  for (const row of resultRows(pmtSumsRows)) {
    pmtMap.set(Number(row.ledger_row_id), toMoney(row.total_paid as string));
  }
  for (const row of allLedger) {
    const computed = (pmtMap.get(row.id) ?? new MoneyDecimal(0)).toDecimalPlaces(2);
    const stored = toMoney(row.paidAmount).toDecimalPlaces(2);
    if (!computed.equals(stored)) {
      snapshot.ledgerSnapshots.push({ id: row.id, oldPaid: stored.toNumber(), newPaid: computed.toNumber() });
      await tx
        .update(propertyMonthlyLedger)
        .set({ paidAmount: computed.toFixed(2) })
        .where(eq(propertyMonthlyLedger.id, row.id));
    }
  }
}
