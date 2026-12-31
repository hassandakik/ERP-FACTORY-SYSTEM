import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { resultRows } from "../../../lib/queryResult";

type GroupSale = { orderId: number; buyerId: number };

/**
 * Factory invoices whose buyer is one of the other chosen companies. A buyer is
 * recognised only by proof: the invoice's container is a container of that
 * company, or Hassan Trading passed it on to that company, or the customer has
 * exactly the company's name. Container trades of Hassan Trading itself are at
 * cost and are no sales of this report, so they need no line here.
 */
export async function readGroupSales(
  tx: DbTransaction,
  sellerId: number,
  orderIds: readonly number[],
  companyIds: readonly number[]
): Promise<Map<number, Set<number>>> {
  const buyers = new Map<number, Set<number>>();
  const others = companyIds.filter((id) => id !== sellerId);
  if (!orderIds.length || !others.length) return buyers;
  const list = (ids: readonly number[]) =>
    sql`(SELECT value::int FROM jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb))`;
  const rows = resultRows<GroupSale>(
    await tx.execute(sql`
      WITH sold AS (
        SELECT o.id, o.customer_id, NULLIF(REPLACE(UPPER(o.container_number), ' ', ''), '') AS container
          FROM customer_orders o WHERE o.company_id = ${sellerId} AND o.id IN ${list(orderIds)}
      ), shipped AS (
        SELECT s.id, c.id AS container_id, c.company_id
          FROM sold s JOIN containers c ON REPLACE(UPPER(c.container_number), ' ', '') = s.container
         WHERE c.company_id <> ${sellerId}
      )
      SELECT id AS "orderId", company_id AS "buyerId" FROM shipped WHERE company_id IN ${list(others)}
      UNION
      SELECT s.id, t.destination_company_id FROM shipped s
        JOIN intercompany_trades t ON t.physical_container_id = s.container_id AND t.state = 'active'
       WHERE t.destination_company_id IN ${list(others)}
      UNION
      SELECT s.id, b.id FROM sold s
        JOIN customers k ON k.id = s.customer_id AND k.company_id = ${sellerId}
        JOIN companies b ON UPPER(TRIM(b.name)) = UPPER(TRIM(k.legal_name))
       WHERE b.id IN ${list(others)}
    `)
  );
  for (const { orderId, buyerId } of rows) buyers.set(orderId, (buyers.get(orderId) ?? new Set()).add(buyerId));
  return buyers;
}
