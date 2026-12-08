import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import { hasLiveFinancialTripTx } from "../../../services/factory/dispatchTripFinancialGuards";

/** Read under the parent order lock also held by dispatch financial posting.
 * Finalized and signed orders remain immutable; otherwise only unsigned bales
 * may be repriced. The original posted amounts are the operational totals' base.
 */
export async function dispatchPricingScopeTx(tx: DbTransaction, companyId: number, orderId: number) {
  if (!(await hasLiveFinancialTripTx(tx, companyId, orderId))) return null;
  const [state] = resultRows<{ locked: boolean }>(await tx.execute(sql`
    SELECT (
      EXISTS (SELECT 1 FROM factory_dispatch_trip_financials
        WHERE company_id = ${companyId} AND order_id = ${orderId} AND status = 'CONSOLIDATED')
      OR EXISTS (SELECT 1 FROM factory_dispatch_order_consolidations
        WHERE company_id = ${companyId} AND order_id = ${orderId}
          AND reconciled_at IS NOT NULL AND status IN ('DRAFT', 'FINALIZED'))
    ) AS locked
  `));
  const posted = resultRows<{ baleId: number; amount: string }>(await tx.execute(sql`
    SELECT b.bale_id AS "baleId", b.line_total::text AS amount
      FROM factory_dispatch_trip_financial_bales b
      JOIN factory_dispatch_trip_financials f
        ON f.id = b.financial_id AND f.company_id = b.company_id
        AND f.order_id = b.order_id AND f.dispatch_id = b.dispatch_id
       WHERE b.company_id = ${companyId} AND b.order_id = ${orderId}
         AND b.snapshot_revision = f.snapshot_revision
         AND f.status IN ('POSTED', 'CONSOLIDATED')
  `));
  return {
    locked: state?.locked !== false,
    postedPrices: new Map(posted.map((row) => [row.baleId, row.amount])),
  };
}
