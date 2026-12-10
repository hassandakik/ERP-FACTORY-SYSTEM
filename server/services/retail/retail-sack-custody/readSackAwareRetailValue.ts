/** Read-only single-statement snapshot of aggregate stock and tracked evidence.
 * Valuation does not post anything or rewrite historical costs. */
import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../../db";
import { MoneyDecimal } from "../../../lib/money";
import { z } from "zod";
import { readOffloadSource } from "./retailSackOffloadSource";
import { savedSackOffloadEventSchema } from "./assertPriorSackOffloadsTx";
import { reconcileSackBookValue } from "./retailSackBookValue.mjs";

const id = z.number().int().positive();
const headerSchema = z.object({
  kind: z.literal("total"),
  value: z.string(),
  rows: z.number().int().nonnegative(),
  negativeRows: z.number().int().nonnegative(),
});
const stockSchema = z.object({
  kind: z.literal("stock"),
  variantId: id,
  locationId: id,
  quantity: z.string(),
  averageCost: z.string(),
  exactValue: z.string(),
});
const sackSchema = z.object({
  kind: z.literal("sack"),
  id,
  metadata: z.record(z.string(), z.unknown()),
});
const eventSchema = z.object({
  kind: z.literal("event"),
  id,
  referenceId: z.string(),
  metadata: z.record(z.string(), z.unknown()),
});
const locationSchema = z.object({
  kind: z.literal("location"),
  locationId: id,
  name: z.string(),
  value: z.string(),
  accountId: id.nullable(),
});
const snapshotSchema = z.discriminatedUnion("kind", [
  headerSchema,
  stockSchema,
  sackSchema,
  eventSchema,
  locationSchema,
]);
async function readInventorySnapshot(executor: DatabaseOrTransaction, companyId: number, byLocation: boolean) {
  const result = await executor.execute(sql`
  WITH sacks AS MATERIALIZED (
    SELECT id,metadata FROM retail_stock_operations
     WHERE company_id=${companyId} AND operation_type='pending_sack' AND metadata->>'status'='submitted'
  ), tracked_keys AS (
    SELECT DISTINCT (piece->>'variantId')::int AS variant_id,(piece->>'locationId')::int AS location_id
     FROM sacks CROSS JOIN LATERAL jsonb_array_elements(sacks.metadata->'batches') AS batch(piece)
     WHERE piece->>'status' IN ('receiving','available')
  ), stock AS MATERIALIZED (
    SELECT variant_id,location_id,quantity,average_cost,COALESCE((sack_value_basis->>'value')::numeric,quantity*average_cost) AS exact_value FROM retail_variant_inventory WHERE company_id=${companyId}
  )
  SELECT jsonb_build_object('kind','total','value',COALESCE(SUM(exact_value),0)::text,
     'rows',COUNT(*)::int,'negativeRows',COUNT(*) FILTER(WHERE quantity<0)::int) AS payload FROM stock
  UNION ALL
  ${
    byLocation
      ? sql`SELECT jsonb_build_object('kind','location','locationId',loc.id,'name',loc.name,
       'value',COALESCE(s.val,0)::text,'accountId',COALESCE(ls.inventory_asset_ledger_account_id,cs.inventory_asset_ledger_account_id,registry.id))
    FROM locations loc
    LEFT JOIN (SELECT location_id,SUM(exact_value) val FROM stock GROUP BY location_id) s ON s.location_id=loc.id
    LEFT JOIN retail_accounting_settings ls ON ls.company_id=loc.company_id AND ls.location_id=loc.id
    LEFT JOIN retail_accounting_settings cs ON cs.company_id=loc.company_id AND cs.location_id IS NULL
    LEFT JOIN ledger_accounts registry ON registry.company_id=loc.company_id AND registry.code='RETAIL-INVENTORY'
    WHERE loc.company_id=${companyId}
    UNION ALL`
      : sql``
  }
  SELECT jsonb_build_object('kind','stock','variantId',stock.variant_id,'locationId',stock.location_id,
    'quantity',stock.quantity::text,'averageCost',stock.average_cost::text,'exactValue',stock.exact_value::text)
    FROM stock JOIN tracked_keys USING(variant_id,location_id)
  UNION ALL
  SELECT jsonb_build_object('kind','sack','id',id,'metadata',metadata) FROM sacks
  UNION ALL
  SELECT jsonb_build_object('kind','event','id',op.id,'referenceId',op.reference_id,'metadata',op.metadata)
    FROM retail_stock_operations op JOIN sacks ON op.reference_id=sacks.id::text
    WHERE op.company_id=${companyId} AND op.operation_type='sack_offload'
 `);
  const records = result.rows.map((row) => snapshotSchema.parse(row.payload));
  return records;
}

function indexSnapshotEvents(records: z.infer<typeof snapshotSchema>[]) {
  const events = new Map<number, z.infer<typeof savedSackOffloadEventSchema>[]>();
  for (const row of records.filter((row) => row.kind === "event")) {
    const event = savedSackOffloadEventSchema.parse(row.metadata);
    if (event.operationId !== row.id || String(event.sackId) !== row.referenceId)
      throw Error("Offload snapshot identity mismatch");
    const group = events.get(event.sackId) ?? [];
    group.push(event);
    events.set(event.sackId, group);
  }
  return events;
}

export async function readSackAwareRetailValue(executor: DatabaseOrTransaction, companyId: number, byLocation = false) {
  const records = await readInventorySnapshot(executor, companyId, byLocation);
  const header = records.find((row) => row.kind === "total");
  if (!header) throw Error("Retail stock valuation snapshot missing");
  const sacks = records.filter((row) => row.kind === "sack");
  if (!sacks.length && !byLocation)
    return {
      value: new MoneyDecimal(header.value),
      rows: header.rows,
      negativeRows: header.negativeRows,
    };
  const events = indexSnapshotEvents(records);
  const valuation = reconcileSackBookValue(
    header.value,
    records.filter((row) => row.kind === "stock"),
    sacks.map((row) => ({
      sackId: row.id,
      sack: readOffloadSource(row.id, row.metadata),
      events: (events.get(row.id) ?? []).sort((a, b) => a.operationId - b.operationId),
    })),
    byLocation
  );
  return {
    value: new MoneyDecimal(valuation.value),
    rows: header.rows,
    negativeRows: header.negativeRows,
    locationValues: byLocation
      ? records
          .filter((row) => row.kind === "location")
          .map((location) => {
            const delta = valuation.locations.find((l) => l.locationId === location.locationId);
            const untracked = new MoneyDecimal(location.value).plus(delta?.aggregateAdjustment ?? 0);
            const accounts = delta?.accounts ?? [];
            return {
              locationId: location.locationId,
              name: location.name,
              accountId: location.accountId,
              untracked: untracked.toFixed(12),
              accounts,
              value: accounts.reduce((v, a) => v.plus(a.booked), untracked).toFixed(12),
            };
          })
      : undefined,
    sackValuation: {
      trackedExactValue: valuation.trackedExactValue,
      trackedBookedValue: valuation.trackedBookedValue,
      projectionResidual: valuation.projectionResidual,
      submittedSacks: sacks.length,
    },
  };
}
