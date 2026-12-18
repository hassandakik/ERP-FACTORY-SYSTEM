// Extracted from ./reverseFactorySackTrip.ts
import { sql } from "drizzle-orm";
import { type DbTransaction } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { readFactorySackTripReconciliationTx } from "../readFactorySackTripReconciliation";

type Trip = Awaited<ReturnType<typeof readFactorySackTripReconciliationTx>>;
export async function readTripReceipts(tx: DbTransaction, companyId: number, factoryCompanyId: number, trip: Trip) {
  await assertTransactionCompanyScope(tx, companyId);
  const records = resultRows<{
    reservationId: number;
    claimId: number;
    baleId: number;
    receiptId: number | null;
    version: number | null;
    status: string | null;
    voucherId: number | null;
    ineligible: boolean;
  }>(
    await tx.execute(sql`
    SELECT r.id AS "reservationId",(r.metadata->>'sourceClaimId')::int AS "claimId",(r.metadata->>'baleId')::int AS "baleId",
      i.id AS "receiptId",(i.metadata->>'version')::int AS version,i.metadata->>'status' AS status,
      (i.metadata->>'voucherId')::int AS "voucherId",EXISTS(SELECT 1 FROM jsonb_array_elements(i.metadata->'batches') b
      WHERE b->>'status' NOT IN ('available','receiving')) AS ineligible
    FROM retail_stock_operations r LEFT JOIN retail_stock_operations i ON i.company_id=r.company_id
      AND i.operation_type IN ('sack_intake_draft','pending_sack') AND i.metadata->>'reservationId'=r.id::text
      AND i.metadata->>'status'<>'discarded'
    WHERE r.company_id=${companyId} AND r.operation_type='sack_source_reservation'
      AND r.metadata->>'factoryCompanyId'=${String(factoryCompanyId)} AND r.metadata->>'financialId'=${String(trip.financialId)}
    ORDER BY r.id,i.id`)
  );
  return records;
}

export function assertReceiptMembership(records: Awaited<ReturnType<typeof readTripReceipts>>, trip: Trip) {
  if (
    records.length !== trip.reservedCount ||
    new Set(records.map((r) => r.baleId)).size !== records.length ||
    records.some(
      (r) =>
        !trip.lines.some(
          (l) =>
            l.baleId === r.baleId &&
            l.status !== "unreserved" &&
            (l.receiptId === null
              ? r.receiptId === null || r.status === "draft"
              : l.receiptId === r.receiptId && l.voucherId === r.voucherId)
        )
    )
  )
    throw Error("Retail receipts and the Factory trip do not reconcile");
}
