import { PgDialect } from "drizzle-orm/pg-core";
import { sql, type SQL } from "drizzle-orm";
import { companyTimeZone } from "@shared/companyTimeZone";
import { savedCompanyTimeZone } from "../accounting/companyBusinessDate";
import { db } from "../../db";
import { resultRows } from "../../lib/queryResult";

/** Read-only projection: never use this source for inventory, allocation, or accounting writes.
 * Negative IDs are reserved for FIN records in reports, never physical bale IDs.
 * A finalized FIN disappears atomically as its normal REF enters the existing source.
 */
export async function pendingProductionSource(companyId: number): Promise<SQL> {
  const zone = companyTimeZone(await savedCompanyTimeZone(companyId));
  return sql`(
    SELECT -p.id AS id, p.company_id, p.erp_location_id,
      (p.details->>'productId')::integer AS product_id,
      (p.details->>'finalizedBy')::integer AS finalized_by,
      p.details->>'workerName' AS worker_name,
      p.details->>'productName' AS product_name,
      p.details->>'articleCode' AS article_code,
      COALESCE(c.name, '') AS category,
      (p.details->>'weightKg')::numeric AS weight_kg,
      'FIN' || lpad(p.id::text, GREATEST(6, length(p.id::text)), '0') AS reference_number,
      'PENDING'::text AS status,
      COALESCE((p.details->>'productionDate')::date, (p.created_at AT TIME ZONE ${zone})::date) AS stock_entry_date,
      p.created_at AT TIME ZONE 'UTC' AS created_at,
      NULL::timestamp AS finalized_at, NULL::timestamp AS deleted_at,
      p.created_at AT TIME ZONE 'UTC' AS pressed_at,
      'FIN' || lpad(p.id::text, GREATEST(6, length(p.id::text)), '0') AS bale_code,
      1 AS quantity, NULL::text AS grade
    FROM factory_pending_bales p
    LEFT JOIN factory_bale_products product ON product.id = (p.details->>'productId')::integer
      AND product.company_id = p.company_id
    LEFT JOIN factory_categories c ON c.id = product.category_id AND c.company_id = p.company_id
    WHERE p.company_id = ${companyId} AND p.finalized_at IS NULL
  )`;
}

export async function productionReportingSource(companyId: number): Promise<SQL> {
  const pending = await pendingProductionSource(companyId);
  return sql`(
    SELECT id, company_id, erp_location_id, product_id, finalized_by, worker_name,
      product_name, article_code, category, weight_kg, reference_number, status,
      stock_entry_date, created_at, finalized_at, deleted_at, pressed_at, bale_code, quantity, grade
    FROM factory_bales WHERE company_id = ${companyId}
    UNION ALL SELECT * FROM ${pending} pending
  )`;
}

type PendingProductionCredit = { date: string; workerId: number; producedBales: number };

/** Pending work is visible in operational targets, but is not bonus/category evidence.
 * Match the existing late-scan carry rule: a scan after End Production belongs to
 * the following day, rather than both days.
 */
export async function loadPendingProductionCredits(companyId: number, start: string, end: string) {
  const source = await pendingProductionSource(companyId);
  const rows = await db.execute(sql`
    SELECT (p.stock_entry_date + CASE WHEN p.created_at > c.ended_at THEN 1 ELSE 0 END)::text AS date,
      p.finalized_by AS "workerId", COUNT(*)::int AS "producedBales"
    FROM ${source} p
    LEFT JOIN factory_staff_tracking_period_closures c ON c.company_id = p.company_id
      AND c.page_type = 'production' AND c.period_type = 'daily'
      AND c.period_start = p.stock_entry_date AND c.period_end = p.stock_entry_date
    WHERE p.finalized_by IS NOT NULL AND p.stock_entry_date BETWEEN ${start}::date - 1 AND ${end}::date
    GROUP BY 1, 2
  `);
  return resultRows<PendingProductionCredit>(rows).filter((row) => row.date >= start && row.date <= end);
}

/** Bridge the same projection into the paginated history's parameterized pool query. */
export async function bindProductionReportingSource(companyId: number, bind: (value: unknown) => string) {
  const query = new PgDialect().sqlToQuery(await productionReportingSource(companyId));
  const placeholders = query.params.map(bind);
  return query.sql.replace(/\$(\d+)/g, (_, index: string) => placeholders[Number(index) - 1]);
}
