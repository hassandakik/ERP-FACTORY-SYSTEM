// Extracted from ./registerFactoryAnalyticsRoutesPart3.ts
import { db } from "../../../db";
import { sql } from "drizzle-orm";
import type { handleGetFactoryAnalyticsCustomerOrderItemsStep1 } from "./handleGetFactoryAnalyticsCustomerOrderItemsStep1";
import type { handleGetFactoryAnalyticsCustomerOrderItemsStep2 } from "./handleGetFactoryAnalyticsCustomerOrderItemsStep2";

export async function handleGetFactoryAnalyticsCustomerOrderItemsStep3({
  profit,
  companyId,
  orderFilters,
  lineFilter,
  safePageSize,
  offset,
}: Pick<
  Extract<ReturnType<typeof handleGetFactoryAnalyticsCustomerOrderItemsStep1>, { done: false }>,
  "profit" | "companyId"
> &
  Pick<
    ReturnType<typeof handleGetFactoryAnalyticsCustomerOrderItemsStep2>,
    "orderFilters" | "lineFilter" | "safePageSize" | "offset"
  >) {
  const profitFilter =
    profit === "profitable"
      ? sql`ir.profit_amount > 0`
      : profit === "loss"
        ? sql`ir.profit_amount < 0`
        : profit === "break-even"
          ? sql`ABS(ir.profit_amount) < 0.005`
          : sql`TRUE`;

  // Build order-level item totals first, then roll them up to one row per
  // article. Customer totals are kept separately for the Qty hover card.
  const queryResult = await db.execute(sql`
        WITH filtered_orders AS MATERIALIZED (
          SELECT
            co.id AS order_id,
            co.order_date,
            co.customer_id,
            c.legal_name AS customer_name
          FROM customer_orders co
          LEFT JOIN customers c ON c.id = co.customer_id AND c.company_id = co.company_id
          LEFT JOIN locations l ON l.id = co.location_id
          WHERE ${sql.join(orderFilters, sql` AND `)}
        ),
        line_totals AS MATERIALIZED (
          SELECT
            fo.order_id,
            fo.order_date,
            fo.customer_id,
            fo.customer_name,
            col.article_code,
            MAX(col.bale_name) AS item_name,
            COALESCE(SUM(col.qty), 0)::int AS qty,
            COALESCE(SUM(col.total_weight::numeric), 0) AS total_weight_kg,
            COALESCE(SUM(
              CASE
                WHEN col.pricing_mode = 'per_kg'
                  AND COALESCE(col.price_per_kg::numeric, 0) > 0
                THEN COALESCE(col.price_per_kg::numeric, 0)
                     * COALESCE(col.total_weight::numeric, 0)
                ELSE COALESCE(col.total_price::numeric, 0)
              END
            ), 0) AS sales_amount
          FROM filtered_orders fo
          JOIN customer_order_lines col ON col.order_id = fo.order_id
          WHERE ${lineFilter}
          GROUP BY
            fo.order_id,
            fo.order_date,
            fo.customer_id,
            fo.customer_name,
            col.article_code
        ),
        bale_totals AS MATERIALIZED (
          SELECT
            cob.order_id,
            COALESCE(cob.article_code, fb.article_code) AS article_code,
            MAX(fb.category) AS category,
            MAX(fb.grade) AS grade,
            COALESCE(SUM(fb.total_cost::numeric), 0) AS cost_amount
          FROM customer_order_bales cob
          JOIN filtered_orders fo ON fo.order_id = cob.order_id
          LEFT JOIN factory_bales fb
            ON fb.id = cob.bale_id
           AND fb.company_id = ${companyId}
          JOIN line_totals lt
            ON lt.order_id = cob.order_id
           AND lt.article_code = COALESCE(cob.article_code, fb.article_code)
          GROUP BY cob.order_id, COALESCE(cob.article_code, fb.article_code)
        ),
        analytics_rows AS MATERIALIZED (
          SELECT
            lt.*,
            bt.category,
            bt.grade,
            COALESCE(bt.cost_amount, 0) AS cost_amount,
            lt.sales_amount - COALESCE(bt.cost_amount, 0) AS profit_amount
          FROM line_totals lt
          LEFT JOIN bale_totals bt
            ON bt.order_id = lt.order_id
           AND bt.article_code = lt.article_code
        ),
        item_rows AS MATERIALIZED (
          SELECT
            ar.article_code,
            MAX(ar.item_name) AS item_name,
            MAX(ar.category) AS category,
            MAX(ar.grade) AS grade,
            MAX(ar.order_date) AS last_order_date,
            COALESCE(SUM(ar.qty), 0)::int AS qty,
            COALESCE(SUM(ar.total_weight_kg), 0) AS total_weight_kg,
            COALESCE(SUM(ar.sales_amount), 0) AS sales_amount,
            COALESCE(SUM(ar.cost_amount), 0) AS cost_amount,
            COALESCE(SUM(ar.profit_amount), 0) AS profit_amount
          FROM analytics_rows ar
          GROUP BY ar.article_code
        ),
        filtered_item_rows AS MATERIALIZED (
          SELECT ir.*
          FROM item_rows ir
          WHERE ${profitFilter}
        ),
        customer_totals AS MATERIALIZED (
          SELECT
            ar.article_code,
            ar.customer_id,
            ar.customer_name,
            COALESCE(SUM(ar.qty), 0)::int AS qty,
            COALESCE(SUM(ar.sales_amount), 0) AS sales_amount,
            COUNT(DISTINCT ar.order_id)::int AS orders
          FROM analytics_rows ar
          JOIN filtered_item_rows fir ON fir.article_code = ar.article_code
          GROUP BY ar.article_code, ar.customer_id, ar.customer_name
        ),
        customer_breakdowns AS MATERIALIZED (
          SELECT
            ct.article_code,
            COUNT(*)::int AS customer_count,
            jsonb_agg(
              jsonb_build_object(
                'customerId', ct.customer_id,
                'customerName', ct.customer_name,
                'qty', ct.qty,
                'salesAmount', ct.sales_amount,
                'orders', ct.orders
              )
              ORDER BY ct.qty DESC, ct.sales_amount DESC, ct.customer_name
            ) AS customer_breakdown
          FROM customer_totals ct
          GROUP BY ct.article_code
        )
        SELECT
          COALESCE((
            SELECT jsonb_build_object(
              'totalOrders', (
                SELECT COUNT(DISTINCT ar.order_id)
                FROM analytics_rows ar
                JOIN filtered_item_rows fir ON fir.article_code = ar.article_code
              ),
              'uniqueCustomers', (
                SELECT COUNT(DISTINCT ar.customer_id)
                FROM analytics_rows ar
                JOIN filtered_item_rows fir ON fir.article_code = ar.article_code
              ),
              'totalBales', COALESCE(SUM(fir.qty), 0),
              'totalWeightKg', COALESCE(SUM(fir.total_weight_kg), 0),
              'totalSales', COALESCE(SUM(fir.sales_amount), 0),
              'totalCost', COALESCE(SUM(fir.cost_amount), 0),
              'grossProfit', COALESCE(SUM(fir.profit_amount), 0)
            )
            FROM filtered_item_rows fir
          ), '{}'::jsonb) AS summary,
          COALESCE((
            SELECT jsonb_agg(row_to_json(paged))
            FROM (
              SELECT
                fir.article_code AS "articleCode",
                fir.item_name AS "itemName",
                fir.category,
                fir.grade,
                fir.last_order_date AS "orderDate",
                fir.qty,
                fir.total_weight_kg AS "totalWeightKg",
                fir.sales_amount AS "salesAmount",
                fir.cost_amount AS "costAmount",
                fir.profit_amount AS "profitAmount",
                COALESCE(cb.customer_count, 0) AS "customerCount",
                COALESCE(cb.customer_breakdown, '[]'::jsonb) AS "customerBreakdown"
              FROM filtered_item_rows fir
              LEFT JOIN customer_breakdowns cb ON cb.article_code = fir.article_code
              ORDER BY fir.sales_amount DESC, fir.qty DESC, fir.article_code
              LIMIT ${safePageSize}
              OFFSET ${offset}
            ) paged
          ), '[]'::jsonb) AS rows,
          (SELECT COUNT(*)::int FROM filtered_item_rows) AS total_rows
      `);
  return { queryResult };
}
