import { db } from "../../../../db";
import { sql } from "drizzle-orm";
import { resultRows } from "../../../../lib/queryResult";
import { OverviewError } from "./loadingDispatchOrderOverviewError";

interface LoadTripInvoiceLinesInput {
  context: { companyId: number; orderId: number };
  dispatchId: number;
}

export function loadTripInvoiceLines({ context, dispatchId }: LoadTripInvoiceLinesInput) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`);
    const [financial] = resultRows(
      await tx.execute(sql`
          SELECT id,snapshot_revision,goods_subtotal::text AS "goodsSubtotal"
          FROM factory_dispatch_trip_financials
          WHERE company_id=${context.companyId} AND order_id=${context.orderId}
            AND dispatch_id=${dispatchId} AND status IN ('POSTED','CONSOLIDATED')
          LIMIT 1
        `)
    );
    if (!financial)
      throw new OverviewError(409, "DISPATCH_TRIP_NOT_POSTED", "Trip must be financially posted before invoice export");
    const records = resultRows(
      await tx.execute(sql`
          SELECT article_code AS "articleCode",product_name AS "productName",
            pricing_mode AS "pricingMode",unit_price::text AS "unitPrice",
            weight_kg::text AS "weightKg",line_total::text AS "lineTotal"
          FROM factory_dispatch_trip_financial_bales
          WHERE company_id=${context.companyId} AND order_id=${context.orderId}
            AND dispatch_id=${dispatchId} AND financial_id=${Number(financial.id)}
            AND snapshot_revision=${Number(financial.snapshot_revision)}
          ORDER BY article_code,product_name,bale_id
        `)
    );
    if (!records.length)
      throw new OverviewError(409, "DISPATCH_TRIP_LINES_MISSING", "Posted trip has no frozen bale pricing");
    return { goodsSubtotal: String(financial.goodsSubtotal), lines: records };
  });
}
