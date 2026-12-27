import { resultRows } from "../../../../lib/queryResult";
import type { DbTransaction } from "../../../../db";
import { sql } from "drizzle-orm";
import { DispatchReconciliationRefusal } from "./emptyContainerInput";
import { z } from "zod";
import { emptyBody, positiveIntParam, type RequestSchemas } from "../../../../lib/validateRequest";

// source=dispatch-reconciliation is still read so the handler can answer its
// USE_ATOMIC_DISPATCH_RECONCILIATION refusal.
export const removeOrderBaleInput = {
  params: z.strictObject({ id: positiveIntParam, baleId: positiveIntParam }),
  query: z.strictObject({ source: z.string().optional() }),
  body: emptyBody,
} satisfies RequestSchemas;

/** A bale scanned into any active truck leaves the loading through its dispatch trip, never from here. */
export async function assertNotScannedOnTripTx(tx: DbTransaction, baleId: number, companyId: number, orderId: number) {
  const scanned = resultRows(
    await tx.execute(sql`
            SELECT 1
              FROM factory_loading_dispatch_scans s
              JOIN factory_loading_dispatches d
                ON d.id = s.dispatch_id AND d.company_id = s.company_id AND d.order_id = s.order_id
             WHERE s.company_id = ${companyId} AND s.order_id = ${orderId}
               AND s.bale_id = ${baleId} AND s.removed_at IS NULL
               AND d.status <> 'CANCELLED'
             LIMIT 1
          `)
  );
  if (scanned.length > 0) {
    throw new DispatchReconciliationRefusal(
      409,
      "This item is scanned on a dispatch trip. Remove the scan through Dispatch Management first."
    );
  }
}

export function requireDraftOrder(currentOrder: { status: string; invoiceNumber: string | null }) {
  if (!currentOrder || !["DRAFT", "LOADING"].includes(currentOrder.status) || currentOrder.invoiceNumber) {
    throw new DispatchReconciliationRefusal(
      409,
      "This loading has posted trips and is no longer open. Use the approved dispatch reconciliation workflow."
    );
  }
}
