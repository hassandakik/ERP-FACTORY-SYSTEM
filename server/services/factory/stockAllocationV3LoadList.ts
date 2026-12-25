/** The company's loads with their bale counts, newest first, for sendBoundedList. */
import { sql, type SQL } from "drizzle-orm";
import { db } from "../../db";

export function loadList(companyId: number, withStatus: SQL) {
  return {
    rows: async (limit: number, offset: number) =>
      (
        await db.execute(sql`
        SELECT
          l.id,
          l.proforma_id       AS "proformaId",
          p.name              AS "proformaName",
          cu.legal_name       AS "customerName",
          cu.id               AS "customerId",
          l.load_name         AS "loadName",
          l.expected_load_date AS "expectedLoadDate",
          l.notes,
          l.status,
          l.created_by_name   AS "createdByName",
          l.created_at        AS "createdAt",
          l.started_at        AS "startedAt",
          l.finalized_at      AS "finalizedAt",
          l.finalized_by_name AS "finalizedByName",
          l.cancelled_at      AS "cancelledAt",
          COUNT(lb.id) FILTER (WHERE lb.removed_at IS NULL)::int AS "totalBales",
          COUNT(lb.id) FILTER (WHERE lb.removed_at IS NULL AND lb.phase = 'scanned')::int AS "scannedBales",
          ROUND(COALESCE(SUM(lb.weight_kg) FILTER (WHERE lb.removed_at IS NULL), 0), 3)::text AS "totalWeightKg",
          ROUND(COALESCE(SUM(lb.weight_kg) FILTER (WHERE lb.removed_at IS NULL AND lb.phase = 'scanned'), 0), 3)::text AS "scannedWeightKg"
        FROM factory_v3_loads l
        LEFT JOIN customer_proformas p  ON p.id = l.proforma_id
        LEFT JOIN customers          cu ON cu.id = p.customer_id
        LEFT JOIN factory_v3_load_bales lb ON lb.load_id = l.id
        WHERE l.company_id = ${companyId}
          ${withStatus}
        GROUP BY l.id, p.name, cu.legal_name, cu.id
        ORDER BY l.created_at DESC, l.id DESC
        LIMIT ${limit} OFFSET ${offset}
      `)
      ).rows,
    count: async () =>
      Number(
        (
          await db.execute<{ total: string }>(
            sql`SELECT COUNT(*) AS total FROM factory_v3_loads l WHERE l.company_id = ${companyId} ${withStatus}`
          )
        ).rows[0]?.total ?? 0
      ),
  };
}
