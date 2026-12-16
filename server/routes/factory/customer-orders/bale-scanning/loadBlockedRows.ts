// Extracted from ./bulk-import.ts
import { db } from "../../../../db";
import { sql } from "drizzle-orm";

export async function loadBlockedRows(companyId: number, orderId: number) {
  return await db.execute(
    sql`SELECT cob.bale_id FROM customer_order_bales cob
              JOIN customer_orders co ON co.id = cob.order_id
              WHERE co.status != 'CANCELLED'
                AND co.company_id = ${companyId}
                AND co.deleted_at IS NULL
                AND cob.order_id != ${orderId}`
  );
}
