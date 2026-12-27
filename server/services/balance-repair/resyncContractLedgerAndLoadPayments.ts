import { db } from "../../db";
import { sql, and, eq } from "drizzle-orm";
import { propertyMonthlyLedger, propertyPayments } from "../../../shared/schema";

interface ResyncContractLedgerAndLoadPaymentsInput {
  contractId: number;
  companyId: number;
}

export async function resyncContractLedgerAndLoadPayments({
  contractId,
  companyId,
}: ResyncContractLedgerAndLoadPaymentsInput) {
  await db.execute(sql`
          UPDATE property_monthly_ledger
          SET paid_amount = COALESCE((
            SELECT SUM(pp.amount::numeric)
            FROM property_payments pp
            WHERE pp.ledger_row_id = property_monthly_ledger.id
          ), 0)
          WHERE contract_id = ${contractId}
        `);

  // ── Phase A2: remove orphaned prepaid rows ────────────────────────────
  // Delete ledger rows where expected_amount = 0 AND paid_amount = 0 —
  // these are empty "prepaid" rows left over after payments were deleted.
  await db
    .delete(propertyMonthlyLedger)
    .where(
      and(
        eq(propertyMonthlyLedger.contractId, contractId),
        eq(propertyMonthlyLedger.companyId, companyId),
        sql`${propertyMonthlyLedger.expectedAmount}::numeric = 0`,
        sql`${propertyMonthlyLedger.paidAmount}::numeric = 0`
      )
    );

  // ── Phase B: JS re-allocation ────────────────────────────────────────
  // Load all payments that are NOT guarantee-to-cash releases.
  // Guarantee-to-cash payments are identified by notes containing
  // "[Guarantee release]", "[Guarantee Received]" or "[Guarantee applied]" — those must never
  // be treated as rent payments.  Regular rent payments that have
  // ledgerRowId = null (orphaned) are included so they get properly linked.
  const payments = await db
    .select()
    .from(propertyPayments)
    .where(
      and(
        eq(propertyPayments.contractId, contractId),
        eq(propertyPayments.companyId, companyId),
        sql`(${propertyPayments.notes} IS NULL OR (${propertyPayments.notes} NOT LIKE '%[Guarantee release]%' AND ${propertyPayments.notes} NOT LIKE '%[Guarantee Received]%' AND ${propertyPayments.notes} NOT LIKE '%[Guarantee applied]%'))`
      )
    )
    .orderBy(propertyPayments.paymentDate, propertyPayments.id);
  return payments;
}
