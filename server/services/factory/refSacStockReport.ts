import { sql, type SQL } from "drizzle-orm";
import { db, type DatabaseOrTransaction } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { HttpError } from "../../lib/httpError";
import { summarizeRefSacStock, type RefSacReportFilters, type RefSacStockRow, type RefSacNetPositionDisclosure } from "@shared/factoryRefSacReports";
import type { FactoryNetPositionAsOf } from "@shared/factoryNetPositionAsOf";
import { netPositionKnownTransactionThrough } from "./netPositionAsOf";

export type RefSacStockScope = Pick<RefSacReportFilters, "locationId" | "categoryId" | "search">;
const MAX_GROUPS = 5000;

/**
 * Each master contributes original kg exactly once, regardless of the number
 * of children. Sold sacks consume their allocation permanently until reversed;
 * voided sacks release allocation. No joins to ordinary bale inventory.
 */
function masterRows(companyId: number, filters: RefSacStockScope): SQL {
  return sql`
    SELECT m.id, m.product_id, m.location_id, p.name AS product_name,
           COALESCE(NULLIF(p.article_code,''), p.code) AS article_code, l.name AS location_name,
           m.original_weight_kg AS original_kg,
           m.original_weight_kg - COALESCE(a.available_kg,0) - COALESCE(a.sold_kg,0) AS remaining_kg,
           COALESCE(a.available_count,0) AS available_count, COALESCE(a.available_kg,0) AS available_kg,
           COALESCE(a.sold_count,0) AS sold_count, COALESCE(a.sold_kg,0) AS sold_kg,
           COALESCE(a.voided_count,0) AS voided_count, COALESCE(a.available_selling_usd,0) AS available_selling_usd,
           COALESCE(a.non_usd_count,0) AS non_usd_count
    FROM factory_master_bales m
    JOIN factory_bale_products p ON p.company_id=m.company_id AND p.id=m.product_id
    JOIN locations l ON l.company_id=m.company_id AND l.id=m.location_id
    LEFT JOIN LATERAL (
      SELECT count(*) FILTER (WHERE s.voided_at IS NULL AND s.sold_sale_id IS NULL) AS available_count,
             sum(s.weight_kg) FILTER (WHERE s.voided_at IS NULL AND s.sold_sale_id IS NULL) AS available_kg,
             count(*) FILTER (WHERE s.voided_at IS NULL AND s.sold_sale_id IS NOT NULL) AS sold_count,
             sum(s.weight_kg) FILTER (WHERE s.voided_at IS NULL AND s.sold_sale_id IS NOT NULL) AS sold_kg,
             count(*) FILTER (WHERE s.voided_at IS NOT NULL) AS voided_count,
             sum(s.selling_price) FILTER (WHERE s.voided_at IS NULL AND s.sold_sale_id IS NULL AND s.currency_code='USD') AS available_selling_usd,
             count(*) FILTER (WHERE s.voided_at IS NULL AND s.sold_sale_id IS NULL AND s.currency_code<>'USD') AS non_usd_count
      FROM factory_ref_sacs s WHERE s.company_id=m.company_id AND s.master_bale_id=m.id
    ) a ON true
    WHERE m.company_id=${companyId}
      ${filters.locationId === undefined ? sql`` : sql`AND m.location_id=${filters.locationId}`}
      ${filters.categoryId === undefined ? sql`` : sql`AND COALESCE(p.category_id,0)=${filters.categoryId}`}
      ${!filters.search ? sql`` : sql`AND position(lower(${filters.search}) in lower(concat_ws(' ',p.name,p.article_code,p.code,m.reference_number)))>0`}
  `;
}

const stockColumns = sql`
  count(*)::int AS "masterCount", count(*) FILTER (WHERE remaining_kg>0)::int AS "openMasterCount",
  COALESCE(sum(original_kg),0)::numeric(30,3)::text AS "originalKg",
  COALESCE(sum(remaining_kg),0)::numeric(30,3)::text AS "remainingKg",
  COALESCE(sum(available_count),0)::int AS "availableCount",
  COALESCE(sum(available_kg),0)::numeric(30,3)::text AS "availableKg",
  COALESCE(sum(sold_count),0)::int AS "soldCount",
  COALESCE(sum(sold_kg),0)::numeric(30,3)::text AS "soldKg",
  COALESCE(sum(voided_count),0)::int AS "voidedCount",
  COALESCE(sum(remaining_kg+available_kg),0)::numeric(30,3)::text AS "physicalKg",
  COALESCE(sum(available_selling_usd),0)::numeric(32,2)::text AS "availableSellingUsd",
  COALESCE(sum(non_usd_count),0)::int AS "nonUsdAvailableCount"
`;

export async function loadRefSacStockRows(executor: DatabaseOrTransaction, companyId: number, filters: RefSacStockScope, priceVisible: boolean) {
  const rows = resultRows<RefSacStockRow & Record<string, unknown>>(await executor.execute(sql`
    WITH masters AS (${masterRows(companyId, filters)})
    SELECT product_id AS "productId", product_name AS "productName", article_code AS "articleCode",
           location_id AS "locationId", location_name AS "locationName", ${stockColumns}
    FROM masters GROUP BY product_id,product_name,article_code,location_id,location_name
    ORDER BY location_name,product_name,product_id,location_id LIMIT ${MAX_GROUPS+1}
  `));
  if (rows.length > MAX_GROUPS) throw new HttpError(409, "Too many REF SAC stock groups. Choose a location or category.");
  const stock = rows.map(row => ({ ...row, availableSellingUsd: priceVisible ? row.availableSellingUsd : null }));
  return { stock, totals: summarizeRefSacStock(stock, priceVisible) };
}

/** Net Position uses the same physical-stock source as the report. Only known
 * USD selling value may enter the live selling-mode inventory line; no cost
 * exists for these independently introduced assets. Historical state is not
 * guessed from mutable prices or today's sold links. */
export async function loadRefSacNetPosition(companyId: number, scope: FactoryNetPositionAsOf, mode: "cost" | "selling"): Promise<RefSacNetPositionDisclosure | null> {
  if (scope.isHistorical) {
    const [row] = resultRows<{ present: boolean } & Record<string, unknown>>(await db.execute(sql`
      SELECT EXISTS(SELECT 1 FROM factory_master_bales m WHERE m.company_id=${companyId}
        AND ${netPositionKnownTransactionThrough(sql`m.business_date`, sql`m.created_at`, scope, "timestamptz")}) AS present
    `));
    return row?.present ? { basis: "historical-unavailable" } : null;
  }
  const [row] = resultRows<RefSacStockRow & Record<string, unknown>>(await db.execute(sql`
    WITH masters AS (${masterRows(companyId,{})})
    SELECT ${stockColumns} FROM masters
  `));
  if (!row || !row.masterCount) return null;
  const usd = row.availableSellingUsd ?? "0.00";
  return {
    basis: "current", remainingKg: row.remainingKg, availableKg: row.availableKg, physicalKg: row.physicalKg,
    availableCount: row.availableCount, availableSellingUsd: usd, nonUsdAvailableCount: row.nonUsdAvailableCount,
    includedSellingUsd: mode === "selling" ? usd : "0.00",
  };
}
