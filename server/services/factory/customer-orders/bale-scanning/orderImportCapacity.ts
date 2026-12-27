import type { DbTransaction } from "../../../../db";
import { evaluateProformaArticleCapacity } from "../proformaCapacityEnforcement";
import { sql } from "drizzle-orm";
import { resultRows } from "../../../../lib/queryResult";

export async function loadExtra(tx: DbTransaction, companyId: number, orderId: number, effectiveArticleCode: string) {
  return resultRows<{ price: string }>(
    await tx.execute(sql`
                SELECT price_per_bale::text AS price
                FROM customer_order_extra_expected_lines
                WHERE company_id = ${companyId} AND order_id = ${orderId}
                  AND UPPER(TRIM(article_code)) = UPPER(TRIM(${effectiveArticleCode}))
                LIMIT 1
              `)
  )[0];
}

export function exceedsProformaCapacity(
  capacity:
    | import("../../../../services/factory/customer-orders/proforma-capacity/proformaCapacityHelpers").ProformaCapacitySnapshot
    | null,
  effectiveArticleCode: string
) {
  return !capacity || !evaluateProformaArticleCapacity(capacity, effectiveArticleCode, 1, "per_loading").allowed;
}
