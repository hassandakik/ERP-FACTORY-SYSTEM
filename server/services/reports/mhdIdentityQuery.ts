import type { MhdPerformance } from "@shared/mhdInventory";
import { pool } from "../../db";
import type { MhdIdentity } from "./mhdItemMatching";

// Aggregate independently before joining aliases. Posted selling_price is the
// historical ERP unit price used by Item Market Analysis, already in base USD.
export const mhdIdentitySql = `
WITH allowed AS (
  SELECT DISTINCT * FROM unnest($1::int[], $2::int[]) AS scope(company_id,location_id)
), stock AS (
  SELECT company_id, stock_item_id, sum(quantity) AS stock
  FROM inventory JOIN allowed USING(company_id,location_id)
  GROUP BY company_id,stock_item_id
), posted AS (
  SELECT v.id,v.company_id,v.location_id,v.voucher_type,v.voucher_date
  FROM vouchers v
  WHERE v.company_id=ANY($1::int[]) AND v.voucher_type IN ('Sales','Credit Note','Debit Note')
    AND v.deleted_at IS NULL AND COALESCE(v.optional,false)=false
    AND ($3::date IS NULL OR v.voucher_date >= $3::date)
    AND ($4::date IS NULL OR v.voucher_date <= $4::date)
), by_location AS (
  SELECT v.company_id,s.stock_item_id,v.location_id,
    min(s.selling_price) AS low,max(s.selling_price) AS high,
    sum(s.quantity) AS gross,sum(s.quantity*s.selling_price) AS revenue,min(v.voucher_date) AS first_day
  FROM posted v JOIN allowed USING(company_id,location_id)
  JOIN sales_items s ON s.voucher_id=v.id
  WHERE v.voucher_type='Sales' AND s.quantity>0
  GROUP BY v.company_id,s.stock_item_id,v.location_id
), sales AS (
  SELECT company_id,stock_item_id,avg(low) AS low,avg(high) AS high,
    sum(gross) AS gross,sum(revenue) AS revenue,min(first_day) AS first_day
  FROM by_location GROUP BY company_id,stock_item_id
), notes AS (
  SELECT v.company_id,n.stock_item_id,
    sum(CASE WHEN v.voucher_type='Credit Note' THEN -n.quantity ELSE n.quantity END) AS delta
  FROM posted v JOIN credit_note_items n ON n.voucher_id=v.id
  JOIN allowed a ON a.company_id=v.company_id AND a.location_id=n.location_id
  WHERE v.voucher_type IN ('Credit Note','Debit Note')
  GROUP BY v.company_id,n.stock_item_id
), incoming AS (
  SELECT c.company_id,l.stock_item_id,sum(l.quantity) AS otw
  FROM containers c JOIN purchase_orders p ON p.container_id=c.id AND p.company_id=c.company_id
  JOIN po_line_items l ON l.po_id=p.id
  WHERE c.status='OTW' AND c.company_id=ANY($5::int[])
  GROUP BY c.company_id,l.stock_item_id
), visible AS (
  SELECT * FROM stock FULL JOIN sales USING(company_id,stock_item_id)
  FULL JOIN notes USING(company_id,stock_item_id) FULL JOIN incoming USING(company_id,stock_item_id)
), aliases AS (
  SELECT company_id,stock_item_id,array_agg(alias_code) AS codes
  FROM stock_item_code_aliases WHERE company_id=ANY($1::int[]) GROUP BY company_id,stock_item_id
)
SELECT i.id,i.company_id AS "companyId",i.code,COALESCE(a.codes,'{}') AS aliases,
 json_build_object('otw',CASE WHEN i.company_id=ANY($5::int[]) THEN coalesce(v.otw,0) END,'stock',coalesce(v.stock,0),'sold',coalesce(v.gross,0)+coalesce(v.delta,0),
 'low',v.low,'high',v.high,'average',v.revenue/nullif(v.gross,0),
 'gross',coalesce(v.gross,0),'revenue',coalesce(v.revenue,0),'first',v.first_day::date) AS metrics
FROM visible v JOIN stock_items i ON i.id=v.stock_item_id AND i.company_id=v.company_id
LEFT JOIN aliases a ON a.stock_item_id=i.id AND a.company_id=i.company_id`;

/** Execute within the caller's tenant scope using only authorized company/location pairs. */
export function queryMhdIdentities(
  pairs: ReadonlyArray<{ company: number; location: number }>,
  filters: { startDate?: string; endDate?: string },
  otwCompanies: ReadonlySet<number>
) {
  return pool.query<MhdIdentity & { metrics: MhdPerformance }>(mhdIdentitySql, [
    pairs.map((p) => p.company),
    pairs.map((p) => p.location),
    filters.startDate ?? null,
    filters.endDate ?? null,
    [...otwCompanies],
  ]);
}
