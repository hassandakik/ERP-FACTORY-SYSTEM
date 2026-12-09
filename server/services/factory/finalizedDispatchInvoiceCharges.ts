import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { resultRows } from "../../lib/queryResult";

/** Read only the customer-facing charges from the locked, consolidated posting revision. */
export async function readFinalizedDispatchInvoiceCharges(
  executor: DatabaseOrTransaction,
  companyId: number,
  orderId: number
) {
  // Older installations can read ordinary finalized invoices before the dispatch migrations.
  const [schema] = resultRows<{ present: boolean }>(
    await executor.execute(sql`
    SELECT to_regclass('public.factory_dispatch_order_consolidations') IS NOT NULL AS present
  `)
  );
  if (!schema?.present) return [];

  const result = await executor.execute(sql`
    SELECT c.id::text AS id, c.name, c.kind, c.amount::text AS amount, d.dispatch_number AS "dispatchNumber"
    FROM factory_dispatch_trip_charges c
    JOIN factory_dispatch_trip_financials f
      ON f.id = c.financial_id AND f.company_id = c.company_id AND f.order_id = c.order_id
     AND f.dispatch_id = c.dispatch_id AND f.status = 'CONSOLIDATED' AND c.revision = f.posting_revision
    JOIN factory_loading_dispatches d
      ON d.id = c.dispatch_id AND d.company_id = c.company_id AND d.order_id = c.order_id
    JOIN factory_dispatch_order_consolidations o
      ON o.company_id = c.company_id AND o.order_id = c.order_id AND o.status = 'FINALIZED'
    WHERE c.company_id = ${companyId} AND c.order_id = ${orderId}
      AND c.kind IN ('BILLABLE', 'DISCOUNT') AND c.locked_at IS NOT NULL
    ORDER BY d.dispatch_number, c.id
  `);
  return resultRows<{ id: string; name: string; kind: string; amount: string; dispatchNumber: number }>(result).map(
    ({ id, name, kind, amount, dispatchNumber }) => ({
      id,
      name,
      dispatchNumber,
      amount: new MoneyDecimal(amount).times(kind === "DISCOUNT" ? -1 : 1).toFixed(2),
    })
  );
}
