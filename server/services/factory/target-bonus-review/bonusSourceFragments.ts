import { sql, type SQL } from "drizzle-orm";
import { BONUS_CATEGORY_COUNTED_BALE_STATUSES } from "../productionBonusCategoryCapture";

/**
 * The company's counted Stock Entry bales `b` with a finalizing worker and a
 * production day from `first` to `last`. The COALESCE test is implied by the
 * stock-entry test beside it; it is the form
 * factory_bales_company_production_date_idx indexes.
 */
export function countedBonusBales(companyId: number, first: SQL, last: SQL): SQL {
  const statuses = BONUS_CATEGORY_COUNTED_BALE_STATUSES.map((status) => sql`${status}`);
  return sql`b.company_id = ${companyId} AND b.finalized_by IS NOT NULL
        AND b.stock_entry_date BETWEEN ${first} AND ${last}
        AND COALESCE(b.stock_entry_date, b.created_at::date) BETWEEN ${first} AND ${last}
        AND b.status IN (${sql.join(statuses, sql`, `)})`;
}

/** `planner_workers`: the workers in a saved Production Planner group, checked once per worker. */
export function plannerWorkersCte(companyId: number): SQL {
  return sql`planner_workers AS MATERIALIZED (
      SELECT member.id FROM factory_workers member
      WHERE member.company_id = ${companyId} AND EXISTS (
        SELECT 1 FROM factory_worker_categories planner
        WHERE planner.company_id=member.company_id
          AND (planner.worker_ids @> jsonb_build_array(member.id)
            OR planner.worker_ids @> jsonb_build_array(member.id::text))
      )
    )`;
}
