// Extracted from ./statsCountryActivityRoutes.ts
import { pool } from "../../db";

export async function loadOffloadsResult(companyIdList: string, startDateStr: string, endDateStr: string) {
  return await pool.query<{
    company_id: string;
    day: unknown;
    cnt: string;
    containers: unknown;
  }>(
    `
          SELECT
            c.company_id::text,
            co.offloaded_at::date AS day,
            COUNT(*)::text        AS cnt,
            json_agg(
              json_build_object(
                'id',              c.id,
                'containerNumber', COALESCE(c.container_number, ''),
                'supplierCode',    s.code,
                'locationName',    l.name
              )
              ORDER BY c.container_number
            ) AS containers
          FROM container_offloads co
          JOIN containers c ON c.id = co.container_id
          LEFT JOIN suppliers s ON s.id = c.supplier_id
          LEFT JOIN locations l ON l.id = co.location_id
          WHERE c.company_id IN (${companyIdList})
            AND co.offloaded_at::date BETWEEN $1::date AND $2::date
          GROUP BY c.company_id, co.offloaded_at::date
        `,
    [startDateStr, endDateStr]
  );
}
