import { loadSettlementRateHistory } from "../../fx/exchangeRateService";
import { sql } from "drizzle-orm";
import { db } from "../../../db";

export function loadSourceEvents(companyId: number, sourceKey: string | null, from: string | null, to: string | null) {
  return [
    db.execute(sql`
      SELECT fc.id,
        fc.created_at::date::text AS date,
        fc.created_at::text AS recorded_at,
        fc.container_number AS reference,
        'Container record (current status: ' || COALESCE(fc.status, '') || ') — ' || COALESCE(fs.name, 'Supplier') AS description,
        UPPER(fc.currency_code) AS currency,
        (COALESCE(fc.total_kg, 0)::numeric * COALESCE(fc.rate_per_kg, 0)::numeric)::text AS native_amount,
        fc.final_payable_amount_usd::text AS usd_amount,
        fc.fx_rate_to_usd::text AS rate,
        NULL::integer AS voucher_id,
        'supplier:' || fc.supplier_id::text AS source_key
      FROM factory_containers fc
      LEFT JOIN factory_suppliers fs ON fs.id = fc.supplier_id AND fs.company_id = fc.company_id
      WHERE fc.company_id = ${companyId} AND fc.deleted_at IS NULL
        AND UPPER(COALESCE(fc.currency_code, 'USD')) <> 'USD'
        ${sourceKey ? sql`AND ('supplier:' || fc.supplier_id::text) = ${sourceKey}` : sql``}
        ${from ? sql`AND fc.created_at::date >= ${from}::date` : sql``}
        ${to ? sql`AND fc.created_at::date <= ${to}::date` : sql``}
      ORDER BY fc.created_at DESC, fc.id DESC LIMIT 201
    `),
    db.execute(sql`
      SELECT p.id, p.date::text AS date, NULL::text AS recorded_at,
        'Supplier payment #' || p.id::text AS reference,
        'Supplier settlement' AS description,
        UPPER(p.currency_code) AS currency,
        (-p.amount::numeric)::text AS native_amount,
        NULL::text AS usd_amount,
        p.fx_rate_to_usd::text AS rate,
        NULL::integer AS voucher_id, 'supplier:' || p.supplier_id::text AS source_key
      FROM factory_supplier_payments p
      WHERE p.company_id = ${companyId}
        AND UPPER(COALESCE(p.currency_code, 'USD')) <> 'USD'
        ${sourceKey ? sql`AND ('supplier:' || p.supplier_id::text) = ${sourceKey}` : sql``}
        ${from ? sql`AND p.date >= ${from}` : sql``}
        ${to ? sql`AND p.date <= ${to}` : sql``}
      ORDER BY p.date DESC, p.id DESC LIMIT 201
    `),
    db.execute(sql`
      SELECT t.id, t.date::text AS date, NULL::text AS recorded_at,
        'Supplier FX transfer #' || t.id::text AS reference,
        'Supplier foreign-currency settlement/conversion' AS description,
        UPPER(t.from_currency_code) AS currency,
        (-t.from_amount::numeric)::text AS native_amount,
        t.to_amount_usd::text AS usd_amount,
        t.fx_rate_to_usd::text AS rate,
        NULL::integer AS voucher_id,
        'supplier:' || t.from_supplier_id::text AS source_key
      FROM factory_supplier_fx_transfers t
      WHERE t.company_id = ${companyId}
        AND UPPER(COALESCE(t.from_currency_code, 'USD')) <> 'USD'
        ${sourceKey ? sql`AND ('supplier:' || t.from_supplier_id::text) = ${sourceKey}` : sql``}
        ${from ? sql`AND t.date >= ${from}` : sql``}
        ${to ? sql`AND t.date <= ${to}` : sql``}
      ORDER BY t.date DESC, t.id DESC LIMIT 201
    `),
  ];
}

export function loadSettlementEvents(
  input: { companyId: number; factory: boolean; from?: unknown; to?: unknown; view?: unknown; sourceKey?: unknown },
  companyId: number,
  from: string | null,
  to: string | null
) {
  return loadSettlementRateHistory(db, input.factory, companyId, from, to);
}

export function validateActivityFilters(input: {
  companyId: number;
  factory: boolean;
  from?: unknown;
  to?: unknown;
  view?: unknown;
  sourceKey?: unknown;
}) {
  const view = input.view ?? "all";
  if (!["all", "accounts", "transactions", "rates"].includes(String(view)) || typeof view !== "string") {
    throw new Error("Invalid FX history view.");
  }
  const sourceKey = input.sourceKey == null || input.sourceKey === "" ? null : input.sourceKey;
  if (
    sourceKey !== null &&
    (typeof sourceKey !== "string" || !/^(ledger|bank|customer|supplier):[1-9]\d{0,9}$/.test(sourceKey))
  ) {
    throw new Error("Invalid FX history account.");
  }
  return { view, sourceKey };
}
