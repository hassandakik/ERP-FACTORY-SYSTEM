import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { DEFAULT_COMPANY_TIME_ZONE } from "@shared/companyTimeZone";
import type { DbTransaction } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import { type ProfitFilters, requireEvidence } from "./sackProfitabilityFilters";
import { savedSackOffloadEventSchema } from "../retail-sack-custody/assertPriorSackOffloadsTx";
import { savedSackSaleAllocationSchema } from "../retail-sack-custody/retailSackPosEvidence";
import { reportSaleSchema } from "./sackProfitabilitySales";
import type { Offload } from "./sackProfitabilityPieces";

const sackRow = z.object({
  id: z.number().int().positive(),
  metadata: z.record(z.string(), z.unknown()),
  importDate: z.string(),
  supplierName: z.string().nullable(),
});
const shortage = z.object({
  sackId: z.number().int().positive(),
  fromLocationId: z.number().int().positive(),
  bookedCost: z.string(),
  ranges: savedSackSaleAllocationSchema.shape.ranges,
});
export type ProfitSackRecord = z.infer<typeof sackRow>;
const importDay = sql`((COALESCE((s.metadata->>'confirmedAt')::timestamptz,s.created_at AT TIME ZONE 'UTC'))
    AT TIME ZONE COALESCE(NULLIF(cs.timezone,''),${DEFAULT_COMPANY_TIME_ZONE}))::date`;
function receiptConditions(companyId: number, f: ProfitFilters) {
  const conditions: SQL[] = [
    sql`s.company_id=${companyId} AND s.operation_type='pending_sack' AND (s.metadata->>'status' IN ('pending','submitted')
    ${f.sackId ? sql`OR (s.metadata->>'status'='reversed' AND s.metadata->>'accountingStatus'='reversed' AND s.metadata->>'reversedFromStatus' IN ('pending','submitted'))` : sql``})`,
  ];
  if (f.sackId) conditions.push(sql`s.id=${f.sackId}`);
  if (f.sackIds)
    conditions.push(
      sql`s.id IN (SELECT value::int FROM jsonb_array_elements_text(${JSON.stringify(f.sackIds)}::jsonb))`
    );
  if (f.supplierId) conditions.push(sql`s.metadata->>'supplierId'=${String(f.supplierId)}`);
  if (f.baleType) conditions.push(sql`lower(trim(s.metadata->>'baleType'))=lower(${f.baleType})`);
  if (f.baleTypeMissing) conditions.push(sql`NULLIF(trim(s.metadata->>'baleType'),'') IS NULL`);
  if (f.articleCode) conditions.push(sql`lower(trim(s.metadata->>'articleCode'))=lower(${f.articleCode})`);
  return conditions;
}

function addItemConditions(conditions: SQL[], f: ProfitFilters) {
  const stockRows: SQL[] = [];
  if (f.category) stockRows.push(sql`lower(trim(item->>'category'))=lower(${f.category})`);
  if (f.minPrice !== undefined) stockRows.push(sql`(item->>'sellingPrice')::numeric>=${f.minPrice}`);
  if (f.maxPrice !== undefined) stockRows.push(sql`(item->>'sellingPrice')::numeric<=${f.maxPrice}`);
  if (stockRows.length)
    conditions.push(
      sql`EXISTS(SELECT 1 FROM jsonb_array_elements(s.metadata->'contents') item WHERE ${sql.join(stockRows, sql` AND `)})`
    );
  if (f.search) {
    const word = sql`lower(${f.search})`;
    conditions.push(sql`(strpos(lower(s.metadata->>'sackReference'),${word})>0 OR
      strpos(lower(COALESCE(s.metadata->>'sackCode','SACK-ID-'||s.id::text)),${word})>0 OR
      strpos(lower(s.metadata->>'articleCode'),${word})>0 OR EXISTS(SELECT 1 FROM jsonb_array_elements(s.metadata->'contents') item
      WHERE strpos(lower(item->>'name'),${word})>0 OR strpos(lower(item->>'sku'),${word})>0) OR EXISTS(
      SELECT 1 FROM jsonb_array_elements(s.metadata->'batches') piece WHERE strpos(lower(piece->>'barcode'),${word})>0))`);
  }
}

function addInventoryConditions(conditions: SQL[], f: ProfitFilters) {
  if (f.offloadFrom || f.offloadTo)
    conditions.push(sql`EXISTS (SELECT 1 FROM retail_stock_operations offload
     WHERE offload.company_id=s.company_id AND offload.operation_type='sack_offload' AND offload.reference_id=s.id::text
       ${f.offloadFrom ? sql`AND offload.metadata->>'offloadDate'>=${f.offloadFrom}` : sql``}
       ${f.offloadTo ? sql`AND offload.metadata->>'offloadDate'<=${f.offloadTo}` : sql``})`);
  if (f.importFrom) conditions.push(sql`${importDay}>=${f.importFrom}::date`);
  if (f.importTo) conditions.push(sql`${importDay}<=${f.importTo}::date`);
  if (f.locationId)
    conditions.push(sql`(s.metadata->'batches' @> ${JSON.stringify([{ locationId: f.locationId }])}::jsonb
     OR ((s.metadata->>'status'='pending' OR s.metadata->>'reversedFromStatus'='pending') AND s.metadata->>'locationId'=${String(f.locationId)}))`);
}

async function selectedSacks(tx: DbTransaction, companyId: number, f: ProfitFilters) {
  const conditions = receiptConditions(companyId, f);
  addItemConditions(conditions, f);
  addInventoryConditions(conditions, f);
  return resultRows(
    await tx.execute(sql`
  SELECT s.id,s.metadata,${importDay}::text AS "importDate",p.legal_name AS "supplierName"
    FROM retail_stock_operations s LEFT JOIN suppliers p ON p.company_id=s.company_id AND p.id::text=s.metadata->>'supplierId'
    LEFT JOIN company_settings cs ON cs.company_id=s.company_id
   WHERE ${sql.join(conditions, sql` AND `)} ORDER BY s.id DESC`)
  ).map((r) => sackRow.parse(r));
}

async function readEvents(tx: DbTransaction, companyId: number, ids: string, hasSacks: boolean) {
  const events = new Map<number, Offload[]>(),
    losses: z.infer<typeof shortage>[] = [];
  if (!hasSacks) return { events, losses };
  const ev = resultRows(
    await tx.execute(sql`
  SELECT id,operation_type,reference_id,metadata FROM retail_stock_operations WHERE company_id=${companyId} AND operation_type IN ('sack_offload','sack_stock_loss')
    AND reference_id IN (SELECT value FROM jsonb_array_elements_text(${ids}::jsonb)) ORDER BY id`)
  );
  for (const row of ev) {
    if (row.operation_type === "sack_stock_loss") {
      const loss = shortage.parse(row.metadata);
      requireEvidence(String(loss.sackId) === row.reference_id, "Stock shortage source changed");
      losses.push(loss);
      continue;
    }
    const event = savedSackOffloadEventSchema.parse(row.metadata);
    requireEvidence(
      row.id === event.operationId && String(event.sackId) === row.reference_id,
      "Offload operation identity changed"
    );
    const group = events.get(event.sackId) ?? [];
    group.push(event);
    events.set(event.sackId, group);
  }
  return { events, losses };
}

// Restrict the data to the selected sacks, while retaining all same-document
// refund lines for cent rounding. A mixed line still includes its legacy tail.
// A narrowed report can use the existing (company,variant,location,created)
// movement index. Never load a sold unit as one ORM row per physical piece.
async function readSales(tx: DbTransaction, companyId: number, ids: string, sacks: ProfitSackRecord[]) {
  const variants = new Set<number>();
  for (const row of sacks) {
    if (!Array.isArray(row.metadata.batches)) continue;
    for (const batch of row.metadata.batches) if (typeof batch?.variantId === "number") variants.add(batch.variantId);
  }
  if (!variants.size) return [];
  const data = resultRows(
    await tx.execute(sql`
  WITH selected AS MATERIALIZED (SELECT value FROM jsonb_array_elements_text(${ids}::jsonb)),
  relevant AS MATERIALIZED (
    SELECT m.id,m.metadata,m.company_id,m.reference_id,m.event_key,m.variant_id,m.location_id,m.quantity_delta
    FROM retail_stock_movements m
    WHERE m.company_id=${companyId} AND m.movement_type='sale' AND m.reference_type='retail_pos_sale'
    AND m.variant_id IN (SELECT value::int FROM jsonb_array_elements_text(${JSON.stringify([...variants])}::jsonb))
    AND m.metadata ? 'sackAllocation' AND EXISTS(SELECT 1 FROM jsonb_array_elements(CASE
       WHEN jsonb_typeof(m.metadata->'sackAllocation'->'ranges')='array' THEN m.metadata->'sackAllocation'->'ranges' ELSE '[]'::jsonb END) r
      JOIN selected ON selected.value=r->>'sackId')
  ), priced_lines AS (
    SELECT i.*,SUM(i.line_total) OVER w AS cum_gross,SUM(i.tax_amount) OVER w AS cum_tax
    FROM retail_pos_sale_items i WHERE i.company_id=${companyId} AND i.sale_id IN (SELECT reference_id::int FROM relevant)
    WINDOW w AS (PARTITION BY i.sale_id ORDER BY i.id ROWS UNBOUNDED PRECEDING)
  ), return_ids AS (SELECT DISTINCT i.return_id FROM retail_pos_return_items i JOIN relevant m ON i.company_id=m.company_id AND i.sale_item_id::text=m.metadata->>'saleItemId'),
  refund_lines AS (
    SELECT ri.*,SUM(ri.gross_unit_price*ri.quantity) OVER w AS cumulative_gross,SUM(ri.tax_amount) OVER w AS cumulative_tax
    FROM retail_pos_return_items ri JOIN return_ids ids ON ids.return_id=ri.return_id WHERE ri.company_id=${companyId}
    WINDOW w AS (PARTITION BY ri.return_id ORDER BY ri.id ROWS UNBOUNDED PRECEDING)
  ), canceled AS (
    SELECT cm.id,cm.company_id,cm.variant_id,cm.location_id,cm.quantity_delta,cm.metadata,ci.id AS item_id,
      cm.quantity_delta*COALESCE(NULLIF(ci.gross_unit_price,0),ci.unit_price) AS gross,
      ci.tax_amount*cm.quantity_delta/ci.quantity AS tax,
      SUM(cm.quantity_delta*COALESCE(NULLIF(ci.gross_unit_price,0),ci.unit_price)) OVER w AS cum_gross,
      SUM(ci.tax_amount*cm.quantity_delta/ci.quantity) OVER w AS cum_tax
    FROM retail_stock_movements cm JOIN retail_pos_sale_items ci ON ci.company_id=cm.company_id AND ci.variant_id=cm.variant_id
      AND ci.id::text=cm.metadata->>'saleItemId' AND cm.reference_id=ci.sale_id::text
    JOIN retail_stock_operations op ON op.company_id=cm.company_id AND op.operation_type='cancellation'
      AND op.reference_id=cm.reference_id AND cm.event_key='cancellation:'||op.id::text||':'||ci.id::text
    WHERE cm.company_id=${companyId} AND cm.movement_type='cancellation' AND cm.reference_type='retail_pos_sale'
      AND cm.reference_id IN (SELECT reference_id FROM relevant)
    WINDOW w AS (PARTITION BY ci.sale_id ORDER BY ci.id ROWS UNBOUNDED PRECEDING)
  )
  SELECT s.id AS "saleId",i.id AS "saleItemId",s.location_id AS "locationId",i.variant_id AS "variantId",s.status,
    i.quantity::text AS quantity,i.returned_quantity::text AS "returnedQuantity",(round(i.cum_gross,2)-round(i.cum_gross-i.line_total,2)-
      round(i.cum_tax,2)+round(i.cum_tax-i.tax_amount,2))::text AS net,
    m.quantity_delta::text AS delta,m.metadata->'sackAllocation' AS movement,COALESCE(rs.lines,'[]'::jsonb) ||
      (CASE WHEN c.id IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object('id',c.id,'cancellation',true,
         'quantity',c.quantity_delta::text,'restocked',true,'refundNet',(round(c.cum_gross,2)-round(c.cum_gross-c.gross,2)
           -round(c.cum_tax,2)+round(c.cum_tax-c.tax,2))::text,'locationId',c.location_id,'variantId',c.variant_id,
         'delta',c.quantity_delta::text,'movement',c.metadata->'sackReturnAllocation')) END) AS returns
  FROM relevant m LEFT JOIN priced_lines i ON i.company_id=m.company_id AND i.id::text=m.metadata->>'saleItemId'
    AND i.variant_id=m.variant_id AND m.event_key='sale:'||i.sale_id::text||':'||i.id::text
  LEFT JOIN retail_pos_sales s ON s.id=i.sale_id AND s.company_id=i.company_id AND s.id::text=m.reference_id AND s.location_id=m.location_id
  LEFT JOIN canceled c ON c.company_id=i.company_id AND c.item_id=i.id
  LEFT JOIN LATERAL (
    SELECT jsonb_agg(jsonb_build_object('id',ri.id,'quantity',ri.quantity::text,'restocked',ri.restocked,
       'refundNet',(round(ri.cumulative_gross,2)-round(ri.cumulative_gross-ri.gross_unit_price*ri.quantity,2)
                    -round(ri.cumulative_tax,2)+round(ri.cumulative_tax-ri.tax_amount,2))::text,
       'locationId',ri.location_id,'variantId',ri.variant_id,'delta',rm.quantity_delta::text,
       'movement',rm.metadata->'sackReturnAllocation') ORDER BY ri.id) AS lines
    FROM refund_lines ri JOIN retail_pos_returns rr ON rr.company_id=ri.company_id AND rr.id=ri.return_id AND rr.sale_id=i.sale_id
    LEFT JOIN retail_stock_movements rm ON rm.company_id=ri.company_id AND rm.location_id=ri.location_id AND rm.variant_id=ri.variant_id
      AND rm.movement_type='return' AND rm.reference_type='retail_pos_return' AND rm.reference_id=rr.id::text
      AND rm.event_key='return:'||rr.id::text||':'||ri.id::text AND rm.metadata->>'saleItemId'=i.id::text
    WHERE ri.company_id=i.company_id AND ri.sale_item_id=i.id
  ) rs ON true ORDER BY i.id`)
  );
  return data.map((r) => reportSaleSchema.parse(r));
}

export async function readProfitSnapshot(tx: DbTransaction, companyId: number, f: ProfitFilters) {
  const [company] = resultRows(
    await tx.execute(sql`SELECT id FROM companies WHERE id=${companyId} AND active AND company_type='retail'`)
  );
  requireEvidence(company, "Active Retail company required");
  const sacks = await selectedSacks(tx, companyId, f);
  const ids = JSON.stringify(sacks.map((s) => s.id));
  const locations = resultRows<{ id: number; name: string }>(
    await tx.execute(sql`SELECT id,name FROM locations WHERE company_id=${companyId}`)
  );
  const names = new Map(locations.map((l) => [l.id, l.name]));
  const { events, losses } = await readEvents(tx, companyId, ids, sacks.length > 0);
  const sales = await readSales(tx, companyId, ids, sacks);
  return { sacks, names, events, losses, sales };
}
