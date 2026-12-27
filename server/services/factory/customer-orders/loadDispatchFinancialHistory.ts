import { resultRows } from "../../../lib/queryResult";
import { db } from "../../../db";
import { sql } from "drizzle-orm";
import type { DispatchPostingScope } from "../assertHardenedFinancialSchemaTx";

export async function loadDispatchFinancialHistory(scope: DispatchPostingScope) {
  const [financial] = resultRows(
    await db.execute(sql`
        SELECT id,status,posting_revision AS "postingRevision",
               valuation_date::text AS "valuationDate",
               goods_subtotal::text AS "goodsSubtotal",
               billable_charges_total::text AS "billableChargesTotal",
               discount_total::text AS "discountTotal",
               customer_total::text AS "customerTotal",posted_at AS "postedAt"
          FROM factory_dispatch_trip_financials
         WHERE company_id=${scope.companyId} AND order_id=${scope.orderId}
           AND dispatch_id=${scope.dispatchId} LIMIT 1
      `)
  );
  const events = resultRows(
    await db.execute(sql`
        SELECT event_type AS "eventType",actor_username AS "actorUsername",
               details,reason,created_at AS "createdAt"
          FROM factory_dispatch_financial_events
         WHERE company_id=${scope.companyId} AND order_id=${scope.orderId}
           AND dispatch_id=${scope.dispatchId}
         ORDER BY id DESC LIMIT 100
      `)
  );
  const postings = resultRows(
    await db.execute(sql`
        SELECT posting_revision AS "revision",kind,amount::text,
               voucher_ids AS "voucherIds",posted_at AS "postedAt",reason
          FROM factory_dispatch_trip_postings
         WHERE company_id=${scope.companyId} AND order_id=${scope.orderId}
           AND dispatch_id=${scope.dispatchId}
         ORDER BY id DESC LIMIT 100
      `)
  );
  return { financial, postings, events };
}
