import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { calculateRunningTableBalance, type TableMovementDay } from "./rollingTableBalanceMath";

/** Read-only, company-scoped display data. No dependency on accounting callers. */
export async function readRollingTableBalance(companyId: number, to?: string) {
  const mixDate = sql`COALESCE(batch_date, DATE(created_at))`;
  const baleDate = sql`COALESCE(DATE(stock_entry_date), DATE(created_at))`;
  const result = await db.execute(sql`
    WITH movements AS (
      SELECT ${mixDate} AS day, SUM(total_weight_kg::numeric) AS in_kg,
             SUM(total_cost::numeric) AS in_value, 0::numeric AS out_kg,
             COUNT(*) FILTER (WHERE total_weight_kg IS NULL OR total_cost IS NULL
               OR total_weight_kg::numeric < 0 OR total_cost::numeric < 0
               OR (total_weight_kg::numeric = 0 AND total_cost::numeric <> 0)) AS invalid
      FROM factory_mix_batches
      WHERE company_id = ${companyId} AND carry_forward_from_id IS NULL AND deleted_at IS NULL
        ${to ? sql`AND ${mixDate} <= ${to}` : sql``}
      GROUP BY 1
      UNION ALL
      SELECT ${baleDate} AS day, 0::numeric AS in_kg, 0::numeric AS in_value,
             SUM(weight_kg::numeric) AS out_kg,
             COUNT(*) FILTER (WHERE weight_kg IS NULL OR weight_kg::numeric < 0) AS invalid
      FROM factory_bales
      WHERE company_id = ${companyId}
        AND status NOT IN ('DELETED', 'REMOVED', 'REPACKED')
        ${to ? sql`AND ${baleDate} <= ${to}` : sql``}
      GROUP BY 1
    )
    SELECT to_char(day, 'YYYY-MM-DD') AS day, SUM(in_kg)::text AS "inKg",
           SUM(in_value)::text AS "inValue", SUM(out_kg)::text AS "outKg",
           SUM(invalid)::text AS invalid
    FROM movements GROUP BY day ORDER BY day
  `);
  const rows = resultRows(result);
  if (
    rows.some(
      (row) =>
        row.invalid !== "0" || [row.day, row.inKg, row.inValue, row.outKg].some((value) => typeof value !== "string")
    )
  )
    return null;
  return calculateRunningTableBalance(
    rows.map((row): TableMovementDay => ({
      day: String(row.day),
      inKg: String(row.inKg),
      inValue: String(row.inValue),
      outKg: String(row.outKg),
    }))
  );
}

/**
 * The report's optional `runningTableBalance` field: present only on the Production
 * view with costs visible, `null` when the estimate is unavailable. Deliberately
 * independent of balanceOnTable, the summary and Net Position.
 */
export async function runningTableBalanceField(view: unknown, costsHidden: boolean, companyId: number, to?: string) {
  if (view !== "production" || costsHidden) return {};
  const runningTableBalance = await readRollingTableBalance(companyId, to).catch((error: unknown) => {
    logger.warn("Running Balance on Table estimate unavailable", { error: getErrorMessage(error) });
    return null;
  });
  return { runningTableBalance };
}
