// Extracted from ./loadingDispatchOrderOverviewRoutes.ts
import { sql } from "drizzle-orm";
import { db } from "../../../../db";
import { resultRows } from "../../../../lib/queryResult";
import { OverviewError } from "./loadingDispatchOrderOverviewError";

// Posted-revision header, frozen bale lines and locked charges for one trip,
// read in a single consistent snapshot.
export function loadPostedTripInvoiceData(context: { companyId: number; orderId: number }, dispatchId: number) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`);
    const [header] = resultRows(
      await tx.execute(sql`
      SELECT f.id AS "financialId",f.snapshot_revision AS revision,
        f.goods_subtotal::text AS goods,f.billable_charges_total::text AS billable,
        f.discount_total::text AS discounts,f.customer_total::text AS total,
        d.dispatch_number AS "tripNumber",d.closed_at AS "closedAt",
        co.container_number AS container,c.legal_name AS customer,
        cmp.name AS company
      FROM factory_dispatch_trip_financials f
      JOIN factory_loading_dispatches d ON d.id=f.dispatch_id AND d.company_id=f.company_id AND d.order_id=f.order_id
      JOIN customer_orders co ON co.id=f.order_id AND co.company_id=f.company_id
      LEFT JOIN customers c ON c.id=co.customer_id AND c.company_id=co.company_id
      LEFT JOIN companies cmp ON cmp.id=f.company_id
      WHERE f.company_id=${context.companyId} AND f.order_id=${context.orderId}
        AND f.dispatch_id=${dispatchId} AND f.status IN ('POSTED','CONSOLIDATED')
      LIMIT 1
    `)
    );
    if (!header)
      throw new OverviewError(
        409,
        "DISPATCH_TRIP_NOT_POSTED",
        "Financially finalize this trip before exporting an invoice"
      );
    const lines = resultRows(
      await tx.execute(sql`
      SELECT article_code AS "articleCode",product_name AS "productName",
        pricing_mode AS "pricingMode",unit_price::text AS "unitPrice",
        weight_kg::text AS "weightKg",line_total::text AS "lineTotal"
      FROM factory_dispatch_trip_financial_bales
      WHERE company_id=${context.companyId} AND order_id=${context.orderId}
        AND dispatch_id=${dispatchId} AND financial_id=${Number(header.financialId)}
        AND snapshot_revision=${Number(header.revision)}
      ORDER BY article_code,product_name,bale_id
    `)
    );
    const charges = resultRows(
      await tx.execute(sql`
      SELECT name,kind,amount::text AS amount
      FROM factory_dispatch_trip_charges
      WHERE company_id=${context.companyId} AND order_id=${context.orderId}
        AND dispatch_id=${dispatchId} AND financial_id=${Number(header.financialId)}
        AND revision=${Number(header.revision)} AND locked_at IS NOT NULL
        AND kind IN ('BILLABLE','DISCOUNT')
      ORDER BY id
    `)
    );
    return { header, lines, charges };
  });
}
