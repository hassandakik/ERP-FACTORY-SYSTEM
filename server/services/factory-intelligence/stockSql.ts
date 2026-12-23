/** Finished bales in stock at the end of a day, and when each bale left the factory's stock. */
import { sql, type SQL } from "drizzle-orm";
import { NO_CODE, UNASSIGNED } from "./baleSql";
import type { ReportContext } from "./reportContext";

const LEFT_WITH_ORDER = sql.raw("('FINALIZED', 'DISPATCHED', 'SOLD', 'INVOICED', 'COMPLETED')");

/**
 * Every dated way out of stock. Only `sale` is outside demand: scans, transfers between locations and
 * repacking are internal. An order still open keeps its bales in stock, as the factory valuation does.
 */
export function exitCte(companyId: number, timezone: string): SQL {
  const local = (column: string) => sql`(${sql.raw(column)} AT TIME ZONE ${timezone})::date`;
  const utc = (column: string) => sql`(${sql.raw(column)} AT TIME ZONE 'UTC' AT TIME ZONE ${timezone})::date`;
  return sql`
  exits AS MATERIALIZED (
    SELECT cob.bale_id, COALESCE(${utc("co.finalized_at")}, ${local("cob.scanned_at")}, co.order_date) AS day, 'sale' AS kind,
           'Order ' || COALESCE(co.invoice_number, co.id::text) AS reference, co.destination,
           '/factory/sales/invoices/' || co.id AS link
      FROM customer_order_bales cob
      JOIN customer_orders co ON co.id = cob.order_id
     WHERE co.company_id = ${companyId} AND co.deleted_at IS NULL AND co.status IN ${LEFT_WITH_ORDER}
    UNION ALL
    SELECT sb.bale_id, s.tx_date, 'sale', 'POS ' || COALESCE(s.sale_number, s.id::text), NULL, NULL
      FROM factory_pos_sale_bales sb JOIN factory_pos_sales s ON s.id = sb.sale_id AND s.company_id = ${companyId}
     WHERE sb.company_id = ${companyId} AND s.status <> 'VOID'
    UNION ALL
    SELECT b.id, w.dispatch_date, 'waste', 'Waste dispatch ' || COALESCE(w.dispatch_number, w.id::text), NULL, NULL
      FROM factory_bales b JOIN factory_bale_waste_dispatches w ON w.id = b.waste_dispatch_id AND w.company_id = ${companyId}
     WHERE b.company_id = ${companyId}
    UNION ALL
    SELECT bale_id, ${local("removed_at")}, 'removed', 'Removed: ' || COALESCE(reason, 'no reason'), NULL, NULL
      FROM factory_physical_bale_deletions WHERE company_id = ${companyId}
    UNION ALL
    SELECT id, ${utc("deleted_at")}, 'removed', 'Bale deleted', NULL, NULL
      FROM factory_bales WHERE company_id = ${companyId} AND deleted_at IS NOT NULL
    UNION ALL
    SELECT id, ${utc("updated_at")}, 'repacked', 'Repacked', NULL, NULL
      FROM factory_bales WHERE company_id = ${companyId} AND status = 'REPACKED' AND deleted_at IS NULL
  ),
  last_exit AS (
    SELECT DISTINCT ON (bale_id) bale_id, day, kind, reference, destination, link
      FROM exits ORDER BY bale_id, day DESC NULLS LAST, kind
  )`;
}

/**
 * Today's stock follows the stored statuses, exactly as the factory valuation counts it. A past day is
 * rebuilt from dated exits; `undated` marks bales whose status says "gone" with no date to prove when.
 */
export function stockCte(context: ReportContext): SQL {
  const { companyId, to, today, timezone, config } = context;
  const historical = to < today;
  const price = sql.raw(config.pricing.basis === "selling" ? "selling_price" : "production_price");
  const present = historical
    ? sql`(e.day > ${to}::date OR (e.day IS NULL AND b.status IN ('IN_STOCK', 'RESERVED_FOR_ORDER', 'RESERVED_FOR_DISPATCH', 'LOST')))`
    : sql`(b.status IN ('IN_STOCK', 'RESERVED_FOR_ORDER', 'RESERVED_FOR_DISPATCH', 'LOST')
           AND NOT (b.status = 'IN_STOCK' AND e.kind IS NOT DISTINCT FROM 'sale')
           OR b.status = 'SOLD' AND b.id IN (
             SELECT cob.bale_id FROM customer_order_bales cob JOIN customer_orders co ON co.id = cob.order_id
              WHERE cob.bale_id IS NOT NULL AND co.company_id = ${companyId} AND co.deleted_at IS NULL
                AND co.status IN ('DRAFT', 'LOADING', 'PENDING_VERIFICATION', 'VERIFIED')))
         AND b.deleted_at IS NULL`;
  return sql`
  ${exitCte(companyId, timezone)},
  article_price AS (
    SELECT DISTINCT ON (article_code) article_code, NULLIF(${price}, 0) AS price
      FROM factory_bale_products WHERE company_id = ${companyId} ORDER BY article_code, id DESC
  ),
  stock AS MATERIALIZED (
    SELECT b.id, b.reference_number, b.status, b.erp_location_id,
           COALESCE(NULLIF(b.article_code, ''), ${NO_CODE}) AS item,
           COALESCE(NULLIF(p.name, ''), NULLIF(b.product_name, ''), NULLIF(b.article_code, ''), ${NO_CODE}) AS item_name,
           COALESCE(NULLIF(cat.name, ''), NULLIF(b.category, ''), ${UNASSIGNED}) AS category,
           COALESCE(NULLIF(b.grade, ''), ${UNASSIGNED}) AS grade,
           COALESCE(NULLIF(l.name, ''), ${UNASSIGNED}) AS location,
           COALESCE(b.weight_kg, 0)::numeric AS kg, NULLIF(b.total_cost, 0) AS cost,
           COALESCE(NULLIF(p.${price}, 0), ap.price) AS price,
           b.stock_entry_date AS entered_on,
           -- The earliest production evidence: a transfer or a new scan never makes a bale younger.
           LEAST(b.stock_entry_date, b.pressed_at::date, b.finalized_at::date) AS made_on
      FROM factory_bales b
      LEFT JOIN last_exit e ON e.bale_id = b.id
      LEFT JOIN factory_bale_products p ON p.id = b.product_id AND p.company_id = ${companyId}
      LEFT JOIN factory_categories cat ON cat.id = p.category_id AND cat.company_id = ${companyId}
      LEFT JOIN article_price ap ON ap.article_code = b.article_code
      LEFT JOIN locations l ON l.id = b.erp_location_id AND l.company_id = ${companyId}
     WHERE b.company_id = ${companyId} AND b.status <> 'PENDING_PRESSING'
       AND COALESCE(b.stock_entry_date, b.created_at::date) <= ${to}::date AND ${present}
  )`;
}

/** Bales gone by status with no dated exit: they cannot be placed in, or taken out of, a past day's stock. */
export function undatedExits(context: Pick<ReportContext, "companyId" | "timezone" | "to">): SQL {
  return sql`
    WITH ${exitCte(context.companyId, context.timezone)}
    SELECT COUNT(*)::int AS count FROM factory_bales b LEFT JOIN last_exit e ON e.bale_id = b.id AND e.day IS NOT NULL
     WHERE b.company_id = ${context.companyId} AND e.bale_id IS NULL
       AND b.status IN ('SOLD', 'DISPATCHED', 'REMOVED', 'DELETED')
       AND COALESCE(b.stock_entry_date, b.created_at::date) <= ${context.to}::date`;
}
