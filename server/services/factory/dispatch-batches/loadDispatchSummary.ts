import { db } from "../../../db";
import { sql } from "drizzle-orm";
import { firstRow } from "../../../lib/queryResult";

export async function loadDispatchSummary(companyId: number) {
  const summaryRes = await db.execute(sql`
        SELECT
          COUNT(*) FILTER (WHERE status NOT IN ('INVOICED', 'CANCELLED'))           AS "uninvoicedCount",
          COUNT(*) FILTER (WHERE status = 'DISPATCHED')                             AS "dispatchedCount",
          COUNT(*) FILTER (WHERE status = 'INVOICED')                               AS "invoicedCount",
          COUNT(*) FILTER (WHERE status = 'LOADING')                                AS "loadingCount"
        FROM customer_dispatch_batches
        WHERE company_id = ${companyId}
      `);
  const s = firstRow<{
    uninvoicedCount: string | null;
    dispatchedCount: string | null;
    invoicedCount: string | null;
    loadingCount: string | null;
  }>(summaryRes);

  const reservedRes = await db.execute(sql`
        SELECT COUNT(*) AS cnt
        FROM customer_dispatch_bale_scans sc
        JOIN customer_dispatch_batches b ON b.id = sc.batch_id
        WHERE sc.company_id = ${companyId}
          AND sc.removed_at IS NULL
          AND b.status NOT IN ('INVOICED', 'CANCELLED')
      `);
  const reservedRow = firstRow<{ cnt: string | null }>(reservedRes);

  const ridesRes = await db.execute(sql`
        SELECT COUNT(*) AS cnt
        FROM customer_dispatch_truck_rides tr
        JOIN customer_dispatch_batches b ON b.id = tr.batch_id
        WHERE tr.company_id = ${companyId}
          AND tr.status = 'DISPATCHED'
          AND b.status NOT IN ('INVOICED', 'CANCELLED')
      `);
  const ridesRow = firstRow<{ cnt: string | null }>(ridesRes);
  return {
    uninvoicedCount: parseInt(s?.uninvoicedCount || "0"),
    dispatchedCount: parseInt(s?.dispatchedCount || "0"),
    invoicedCount: parseInt(s?.invoicedCount || "0"),
    loadingCount: parseInt(s?.loadingCount || "0"),
    reservedBalesCount: parseInt(reservedRow?.cnt || "0"),
    dispatchedRidesNotInvoiced: parseInt(ridesRow?.cnt || "0"),
  };
}
