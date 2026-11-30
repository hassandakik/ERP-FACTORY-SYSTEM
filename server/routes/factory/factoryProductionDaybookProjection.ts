import { productionBaleDateSql, productionBaleEligibleSql } from "../../services/factory/productionBaleScope";

interface ProductionDaybookScope {
  companyParam: string;
  bind: (value: unknown) => string;
  startDate?: string;
  endDate?: string;
  currentUserId?: string;
  elevatedRole: boolean;
  ownOnly: boolean;
}

/**
 * Rebuild operational Daybook rows from live, company-scoped bales before
 * filtering, counting or pagination. Original stock-entry events are retained
 * unchanged as audit evidence and to identify their author/group.
 *
 * All event dates must be searched: a correction may have moved just one bale
 * in a batch to a different day. A bale appears at most once, even if legacy
 * metadata references it multiple times. Invalid legacy JSON cannot fail a read.
 * Unlinked/imported bales are visible only to users with unrestricted access.
 *
 * Every dynamic value is a positional bind from the caller. The other SQL
 * fragments are fixed, trusted expressions from productionBaleScope.
 */
export function buildProductionDaybookCtes({
  companyParam,
  bind,
  startDate,
  endDate,
  currentUserId,
  elevatedRole,
  ownOnly,
}: ProductionDaybookScope): string {
  const date = productionBaleDateSql("b");
  const conditions = [`b.company_id = ${companyParam}`, productionBaleEligibleSql("b")];
  if (startDate) conditions.push(`${date} >= ${bind(startDate)}::date`);
  if (endDate) conditions.push(`${date} <= ${bind(endDate)}::date`);

  let visibility = "TRUE";
  if (!elevatedRole || ownOnly) {
    if (!currentUserId) visibility = "FALSE";
    else {
      const userParam = bind(currentUserId);
      visibility = elevatedRole
        ? `e.event_id IS NOT NULL AND (e.created_by = ${userParam} OR e.created_by IS NULL)`
        : `e.event_id IS NOT NULL AND e.created_by = ${userParam}`;
    }
  }

  return `
    candidate_bales AS MATERIALIZED (
      SELECT b.id, b.company_id, ${date} AS production_date, b.reference_number,
        COALESCE(p.name, b.product_name, b.article_code, 'Unknown') AS product_name,
        COALESCE(p.article_code, b.article_code) AS article_code,
        b.weight_kg, b.status, b.finalized_by,
        COALESCE(w.full_name, b.worker_name) AS worker_name,
        b.created_at, b.erp_location_id,
        COALESCE(NULLIF(p.production_price, 0), ap.production_price, 0) AS price
      FROM factory_bales b
      LEFT JOIN factory_bale_products p ON p.id = b.product_id AND p.company_id = b.company_id
      -- Bales without a priced product take the price of the product with their article code.
      LEFT JOIN LATERAL (
        SELECT a.production_price FROM factory_bale_products a
        WHERE a.company_id = b.company_id AND a.article_code = b.article_code
        ORDER BY a.id DESC LIMIT 1
      ) ap ON COALESCE(p.production_price, 0) = 0 AND b.article_code IS NOT NULL
      LEFT JOIN factory_workers w ON w.id = b.finalized_by AND w.company_id = b.company_id
      WHERE ${conditions.join(" AND ")}
    ),
    event_metadata AS MATERIALIZED (
      SELECT f.id, f.created_by, f.created_at,
        CASE WHEN pg_input_is_valid(f.meta_json, 'jsonb') THEN f.meta_json::jsonb ELSE '{}'::jsonb END AS meta
      FROM factory_daybook_entries f
      WHERE f.company_id = ${companyParam} AND f.tx_type = 'BALE_STOCK_ENTRY'
    ),
    event_links AS (
      SELECT DISTINCT ON (b.id) b.id AS bale_id, e.id AS event_id, e.created_by, e.created_at
      FROM event_metadata e
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(e.meta->'bales') = 'array' THEN e.meta->'bales' ELSE '[]'::jsonb END
      ) item
      JOIN candidate_bales b ON item->>'id' = b.id::text
      ORDER BY b.id, e.id DESC
    ),
    production_rows AS (
      SELECT
        -- Separate read-only synthetic ID range (voucher IDs are negative int32).
        (-4294967296::bigint - MIN(b.id))::double precision AS id,
        b.company_id AS "companyId", b.production_date::text AS "txDate",
        'BALE_STOCK_ENTRY'::text AS "txType", NULL::int AS "referenceId", NULL::text AS "referenceTable",
        COUNT(*)::text || ' bales - ' || STRING_AGG(DISTINCT b.product_name, ' | ' ORDER BY b.product_name) AS description,
        JSONB_BUILD_OBJECT(
          'valueBasis', 'production price per bale',
          'bales', JSONB_AGG(JSONB_BUILD_OBJECT(
            'id', b.id, 'ref', b.reference_number, 'productName', b.product_name,
            'articleCode', b.article_code, 'weightKg', b.weight_kg::text,
            'status', b.status, 'workerId', b.finalized_by, 'workerName', b.worker_name,
            'locationId', b.erp_location_id, 'productionPrice', ROUND(b.price, 2)::text
          ) ORDER BY b.id)
        )::text AS "metaJson",
        'USD'::text AS "currencyCode", ROUND(SUM(ROUND(b.price, 2)), 2)::text AS "amountCurrency",
        '1'::text AS "fxRateToUsd", ROUND(SUM(ROUND(b.price, 2)), 2)::text AS "amountUsd",
        NULL::text AS "effectiveDate", MIN(COALESCE(e.created_at, b.created_at)) AS "createdAt",
        e.created_by AS "createdBy", FALSE AS optional, NULL::text AS "voucherNumber",
        b.production_date AS sort_date
      FROM candidate_bales b
      LEFT JOIN event_links e ON e.bale_id = b.id
      WHERE ${visibility}
      GROUP BY b.company_id, b.production_date, e.event_id, e.created_by
    )`;
}
