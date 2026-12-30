import { linkedProductionBalesSql, productionBaleRowsSql } from "./linkedProductionBalesSql";
import { productionBaleDateSql, productionBaleEligibleSql } from "../../../services/factory/productionBaleScope";

interface ProductionDaybookScope {
  companyParam: string;
  bind: (value: unknown) => string;
  startDate?: string;
  endDate?: string;
  currentUserId?: string;
  elevatedRole: boolean;
  ownOnly: boolean;
}

function productionEventVisibility({ elevatedRole, ownOnly, currentUserId, bind }: ProductionDaybookScope): string {
  if (elevatedRole && !ownOnly) return "TRUE";
  if (!currentUserId) return "FALSE";
  const userParam = bind(currentUserId);
  return elevatedRole
    ? `b.event_id IS NOT NULL AND (b.created_by = ${userParam} OR b.created_by IS NULL)`
    : `b.event_id IS NOT NULL AND b.created_by = ${userParam}`;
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
export function buildProductionDaybookCtes(scope: ProductionDaybookScope, typesOnly = false): string {
  const { companyParam, bind, startDate, endDate, elevatedRole, ownOnly } = scope;
  const date = productionBaleDateSql("b");
  const conditions = [`b.company_id = ${companyParam}`, productionBaleEligibleSql("b")];
  if (startDate) conditions.push(`${date} >= ${bind(startDate)}::date`);
  if (endDate) conditions.push(`${date} <= ${bind(endDate)}::date`);

  // An unrestricted filter dropdown only needs to know whether any live bale
  // exists in the date range. Its group, author, product and price cannot
  // change the single production type returned.
  if (typesOnly && elevatedRole && !ownOnly) {
    return `production_rows AS (
      SELECT 'BALE_STOCK_ENTRY'::text AS "txType"
      WHERE EXISTS (SELECT 1 FROM factory_bales b WHERE ${conditions.join(" AND ")})
    )`;
  }

  const visibility = productionEventVisibility(scope);

  return `
    ${linkedProductionBalesSql(companyParam, date, conditions)},
    production_rows AS (
      ${
        typesOnly
          ? `SELECT 'BALE_STOCK_ENTRY'::text AS "txType"
      FROM linked_bales b
      WHERE ${visibility} LIMIT 1`
          : `SELECT
        -- Separate read-only synthetic ID range (voucher IDs are negative int32).
        (-4294967296::bigint - MIN(b.id))::double precision AS id,
        b.company_id AS "companyId", b.production_date::text AS "txDate",
        'BALE_STOCK_ENTRY'::text AS "txType", NULL::int AS "referenceId", NULL::text AS "referenceTable",
        COUNT(*)::text || ' bales - ' || STRING_AGG(DISTINCT b.product_name, ' | ' ORDER BY b.product_name) AS description,
        NULL::text AS "metaJson",
        'USD'::text AS "currencyCode", ROUND(SUM(ROUND(b.price, 2)), 2)::text AS "amountCurrency",
        '1'::text AS "fxRateToUsd", ROUND(SUM(ROUND(b.price, 2)), 2)::text AS "amountUsd",
        NULL::text AS "effectiveDate", MIN(COALESCE(b.event_created_at, b.created_at)) AS "createdAt",
        b.created_by AS "createdBy", FALSE AS optional, NULL::text AS "voucherNumber",
        b.production_date AS sort_date,
        1 AS dedup_rank, ARRAY_AGG(b.id) AS bale_ids
      FROM linked_bales b
      WHERE ${visibility}
      GROUP BY b.company_id, b.production_date, b.event_id, b.created_by`
      }
    )`;
}

/**
 * The bale list ("metaJson") of one production row on the requested page, read
 * by bale id. Building it for every production row, only to return one page,
 * took most of the time of a Daybook without dates.
 */
export function pageProductionMetaSql(companyParam: string): string {
  return `(SELECT JSONB_BUILD_OBJECT(
          'valueBasis', 'production price per bale',
          'bales', JSONB_AGG(JSONB_BUILD_OBJECT(
            'id', b.id, 'ref', b.reference_number, 'productName', b.product_name,
            'articleCode', b.article_code, 'weightKg', b.weight_kg::text,
            'status', b.status, 'workerId', b.finalized_by, 'workerName', b.worker_name,
            'locationId', b.erp_location_id, 'productionPrice', ROUND(b.price, 2)::text
          ) ORDER BY b.id)
        )::text
      FROM (
        ${productionBaleRowsSql(productionBaleDateSql("b"))}
        WHERE b.company_id = ${companyParam} AND b.id = ANY(page_rows.bale_ids)
      ) b)`;
}
