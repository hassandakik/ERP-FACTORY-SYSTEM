import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { firstRow } from "../../../lib/queryResult";
import { sqlArray } from "../../../lib/sqlArray";

/** The first of these bales that another order, not cancelled or deleted, also holds. Lock the bales first. */
export async function findBaleOnAnotherOrder(tx: DbTransaction, baleIds: number[], orderId: number) {
  return firstRow<{ baleId: number; baleReference: string | null; orderId: number }>(
    await tx.execute(sql`
      SELECT cob.bale_id AS "baleId", cob.bale_reference AS "baleReference",
             cob.order_id AS "orderId"
      FROM customer_order_bales cob
      JOIN customer_orders co ON co.id = cob.order_id
      WHERE cob.bale_id = ANY(${sqlArray(baleIds)})
        AND cob.order_id <> ${orderId}
        AND co.status <> 'CANCELLED'
        AND co.deleted_at IS NULL
      ORDER BY cob.id
      LIMIT 1
    `)
  );
}
