// Extracted from ./factoryProductionDaybookProjection.ts
import { productionBalePriceSql } from "../../../services/factory/productionBaleScope";

const rowSecurityActive = `row_security_active('public.factory_daybook_entries')`;

/**
 * Match each live bale to its latest audit event, including date-corrected and imported bales.
 *
 * The ids an event lists are indexed (migration 0108), so each bale looks up its
 * own events. PostgreSQL does not use that index for a role subject to row
 * security (array operators are not leakproof), and a lookup per bale would then
 * read every event each time; such a role parses all events once instead. Only
 * one branch runs, and both give the same rows.
 */
export function linkedProductionBalesSql(companyParam: string, date: string, conditions: string[]): string {
  return `
    candidate_bales AS (
      SELECT b.id, b.company_id, ${date} AS production_date, b.reference_number,
        COALESCE(p.name, b.product_name, b.article_code, 'Unknown') AS product_name,
        COALESCE(p.article_code, b.article_code) AS article_code,
        b.weight_kg, b.status, b.finalized_by,
        COALESCE(w.full_name, b.worker_name) AS worker_name,
        b.created_at, b.erp_location_id, ${productionBalePriceSql("b", "p")} AS price
      FROM factory_bales b
      LEFT JOIN factory_bale_products p ON p.id = b.product_id AND p.company_id = b.company_id
      LEFT JOIN factory_workers w ON w.id = b.finalized_by AND w.company_id = b.company_id
      WHERE ${conditions.join(" AND ")}
    ),
    event_metadata AS MATERIALIZED (
      SELECT f.id, f.created_by, f.created_at,
        CASE WHEN pg_input_is_valid(f.meta_json, 'jsonb') THEN f.meta_json::jsonb ELSE '{}'::jsonb END AS meta
      FROM factory_daybook_entries f
      WHERE f.company_id = ${companyParam} AND f.tx_type = 'BALE_STOCK_ENTRY'
    ),
    event_items AS (
      SELECT item->>'id' AS bale_key, e.id, e.created_by, e.created_at
      FROM event_metadata e
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(e.meta->'bales') = 'array' THEN e.meta->'bales' ELSE '[]'::jsonb END
      ) item
    ),
    linked_bales AS (
      -- Keep the latest author before applying visibility. Carry each live
      -- bale through this join once, including bales without an audit event.
      SELECT b.*, e.id AS event_id, e.created_by, e.created_at AS event_created_at
      FROM candidate_bales b
      LEFT JOIN LATERAL (
        SELECT f.id, f.created_by, f.created_at FROM factory_daybook_entries f
        WHERE f.company_id = ${companyParam} AND f.tx_type = 'BALE_STOCK_ENTRY'
          AND factory_stock_entry_event_bale_ids(f.meta_json) @> ARRAY[b.id::text]
        ORDER BY f.id DESC LIMIT 1
      ) e ON TRUE
      WHERE NOT ${rowSecurityActive}
      UNION ALL
      SELECT * FROM (
        SELECT DISTINCT ON (b.id) b.*, e.id AS event_id, e.created_by, e.created_at AS event_created_at
        FROM candidate_bales b LEFT JOIN event_items e ON e.bale_key = b.id::text
        ORDER BY b.id, e.id DESC
      ) parsed_links
      WHERE ${rowSecurityActive}
    )`;
}
