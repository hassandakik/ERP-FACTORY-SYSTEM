import { eq, sql, type SQL } from "drizzle-orm";
import { companySettings } from "@shared/schema";
import { companyTimeZone } from "@shared/companyTimeZone";
import type { StockReportCheck } from "@shared/stockSummaryProfitability";
import type { DbTransaction } from "../../../db";
import { sumMoney, toMoney } from "../../../lib/money";
import { resultRows } from "../../../lib/queryResult";
import { retailStockSubLedgerValue } from "../../retail/planRetailInventoryOpeningTx";
import type { CompanyPeriod } from "./readErpCompany";
import { compareVouchers, type VoucherEvidence } from "./readErpLedgerEvidence";
import { compareRounded, coverageCheck, notApplicable } from "./reportChecks";
import type { CompanyReportData, ReportPlace } from "./reportRow";
import { reportRows } from "./reportTotals";
import { retailLines, type RetailMovement, type RetailRefund, type RetailStockRow } from "./retailLines";

interface Scope extends CompanyPeriod {
  timeZone: string;
}

const inLocations = (scope: Scope) => sql`IN ${scope.locationIds}`;
const localDay = (scope: Scope, column: SQL) =>
  sql`((${column} AT TIME ZONE 'UTC') AT TIME ZONE ${scope.timeZone})::date`;

async function readStock(tx: DbTransaction, scope: Scope) {
  return resultRows<RetailStockRow & Record<string, unknown>>(
    await tx.execute(sql`
      SELECT variant_id AS "variantId", location_id AS "locationId", quantity::text, average_cost::text AS "averageCost",
             COALESCE((sack_value_basis->>'value')::numeric, quantity * average_cost)::text AS value
        FROM retail_variant_inventory WHERE company_id = ${scope.companyId} AND location_id ${inLocations(scope)}
    `)
  );
}

/** The cost each kind of movement keeps: the sold line, the purchase, the transfer, or the average before and after. */
async function readMovements(tx: DbTransaction, scope: Scope) {
  return resultRows<RetailMovement & Record<string, unknown>>(
    await tx.execute(sql`
      SELECT m.id, m.variant_id AS "variantId", m.location_id AS "locationId", m.movement_type AS type,
             ${localDay(scope, sql`m.created_at`)}::text AS day,
             ${localDay(scope, sql`m.created_at`)} > ${scope.endDate}::date AS "afterPeriod",
             m.quantity_delta::text AS quantity, m.quantity_after::text AS "quantityAfter",
             COALESCE(i.unit_cost::text, m.metadata->>'unitCostBase', m.metadata->>'sourceUnitCost') AS "unitCost",
             COALESCE(
               m.metadata->'sackAllocation'->>'bookedCost', m.metadata->'sackReturnAllocation'->>'bookedCost',
               m.metadata->>'baseValue',
               (m.quantity_after * (m.metadata->>'averageCostAfter')::numeric
                 - m.quantity_before * (m.metadata->>'averageCostBefore')::numeric)::text) AS "totalCost",
             CASE WHEN m.movement_type IN ('transfer_in', 'transfer_out')
                  THEN REGEXP_REPLACE(m.event_key, ':(in|out)$', '') END AS "transferKey",
             CASE WHEN s.id IS NOT NULL THEN jsonb_build_object(
               'id', s.id, 'amount', ROUND(ABS(m.quantity_delta) * i.unit_price, 2)::text,
               'voucherId', s.accounting_voucher_id, 'canceled', s.status <> 'completed') END AS sale
        FROM retail_stock_movements m
        LEFT JOIN retail_pos_return_items r ON m.movement_type = 'return' AND r.company_id = m.company_id
         AND m.event_key = 'return:' || r.return_id::text || ':' || r.id::text
        LEFT JOIN retail_pos_sale_items i ON i.company_id = m.company_id AND i.id = COALESCE(r.sale_item_id,
          CASE WHEN m.movement_type = 'sale' THEN (m.metadata->>'saleItemId')::int END)
        LEFT JOIN retail_pos_sales s ON s.id = i.sale_id AND s.company_id = m.company_id
       WHERE m.company_id = ${scope.companyId} AND m.location_id ${inLocations(scope)}
         AND ${localDay(scope, sql`m.created_at`)} >= ${scope.startDate}::date
       ORDER BY m.id
    `)
  );
}

async function readRefunds(tx: DbTransaction, scope: Scope) {
  return resultRows<RetailRefund & Record<string, unknown>>(
    await tx.execute(sql`
      SELECT i.id, r.sale_id AS "saleId", i.variant_id AS "variantId", s.location_id AS "locationId",
             ${localDay(scope, sql`r.created_at`)}::text AS day, i.quantity::text,
             ROUND(i.quantity * i.unit_price, 2)::text AS amount
        FROM retail_pos_return_items i
        JOIN retail_pos_returns r ON r.id = i.return_id AND r.company_id = i.company_id
        JOIN retail_pos_sales s ON s.id = r.sale_id AND s.company_id = r.company_id AND s.status = 'completed'
       WHERE i.company_id = ${scope.companyId} AND NOT i.restocked AND s.location_id ${inLocations(scope)}
         AND ${localDay(scope, sql`r.created_at`)} BETWEEN ${scope.startDate}::date AND ${scope.endDate}::date
    `)
  );
}

async function readPlaces(tx: DbTransaction, scope: Scope) {
  const variants = resultRows<{ id: number; code: string; name: string; groupName: string }>(
    await tx.execute(sql`
      SELECT v.id, COALESCE(NULLIF(v.sku, ''), v.barcode, p.code, '') AS code,
             CONCAT_WS(' · ', p.name, NULLIF(v.color, ''), NULLIF(v.size, '')) AS name,
             COALESCE(p.category, '') AS "groupName"
        FROM retail_product_variants v JOIN retail_products p ON p.id = v.product_id AND p.company_id = v.company_id
       WHERE v.company_id = ${scope.companyId}
    `)
  );
  const places = resultRows<{ id: number; name: string }>(
    await tx.execute(sql`SELECT id, name FROM locations WHERE company_id = ${scope.companyId}`)
  );
  const items = new Map(variants.map((variant) => [variant.id, variant]));
  const locations = new Map(places.map((place) => [place.id, place.name]));
  return (variantId: number, locationId: number): ReportPlace => {
    const { code = "", name = "", groupName = "" } = items.get(variantId) ?? {};
    const locationName = locations.get(locationId) ?? "";
    return { locationId, locationName, itemId: variantId, itemKind: "variant", code, name, groupName, uom: "PCS" };
  };
}

/** Each sale of the period against the income its voucher booked. */
async function salesCheck(tx: DbTransaction, scope: Scope): Promise<StockReportCheck> {
  const evidence = resultRows<VoucherEvidence & Record<string, unknown>>(
    await tx.execute(sql`
      SELECT COALESCE(s.accounting_voucher_id, 0) AS "voucherId", COUNT(i.id)::int AS lines,
             COALESCE(SUM(ROUND(i.quantity * i.unit_price, 2)), 0)::text AS document,
             COALESCE((SELECT SUM(e.credit_amount - e.debit_amount) FROM voucher_entries e
                         JOIN vouchers v ON v.id = e.voucher_id AND v.deleted_at IS NULL AND NOT v.optional
                         JOIN ledger_accounts a ON a.id = e.ledger_account_id AND a.company_id = ${scope.companyId}
                        WHERE v.id = s.accounting_voucher_id AND a.account_type ILIKE '%income%'), 0)::text AS ledger
        FROM retail_pos_sales s LEFT JOIN retail_pos_sale_items i ON i.sale_id = s.id AND i.company_id = s.company_id
       WHERE s.company_id = ${scope.companyId} AND s.status = 'completed' AND s.location_id ${inLocations(scope)}
         AND ${localDay(scope, sql`s.created_at`)} BETWEEN ${scope.startDate}::date AND ${scope.endDate}::date
       GROUP BY s.id
    `)
  );
  return compareVouchers("sales-ledger", evidence);
}

async function liveValueCheck(tx: DbTransaction, scope: Scope, stock: readonly RetailStockRow[]) {
  if (!scope.wholeCompany) return notApplicable("stock-value");
  const books = (await retailStockSubLedgerValue(tx, scope.companyId)).value;
  const mine = sumMoney(stock.map((row) => row.value));
  return compareRounded("stock-value", mine, books, mine.minus(books).abs().gt("0.01") ? 1 : 0);
}

/** Online Retail: pieces per shop, from the retail stock movements. Sacks not opened yet are not stock items. */
export async function readRetailCompany(tx: DbTransaction, period: CompanyPeriod): Promise<CompanyReportData> {
  const [settings] = await tx
    .select({ timezone: companySettings.timezone })
    .from(companySettings)
    .where(eq(companySettings.companyId, period.companyId))
    .limit(1);
  const scope: Scope = { ...period, timeZone: companyTimeZone(settings?.timezone) };
  const stock = await readStock(tx, scope);
  const { opening, lines, brokenChains, withoutCost } = retailLines({
    stock,
    movements: await readMovements(tx, scope),
    refunds: await readRefunds(tx, scope),
    place: await readPlaces(tx, scope),
  });
  const closing = reportRows(period.companyId, { opening, lines });
  const unpriced = closing.filter((row) => row.closing.quantity.gt(0) && !row.closing.value.gt(0)).length;
  const anomalies = closing.filter((row) => row.closing.quantity.lte(0) && !row.closing.value.isZero());
  return {
    source: "retail",
    opening,
    lines,
    checks: [
      await liveValueCheck(tx, scope, stock),
      await salesCheck(tx, scope),
      coverageCheck("cost-coverage", unpriced + withoutCost),
      coverageCheck("history-coverage", brokenChains),
      coverageCheck(
        "valuation-anomalies",
        anomalies.length,
        toMoney(sumMoney(anomalies.map((row) => row.closing.value)))
      ),
    ],
    warnings: [],
  };
}
