/** Read-only single-statement snapshot of aggregate stock and tracked evidence.
 * Valuation does not post anything or rewrite historical costs. */
import {sql} from "drizzle-orm";
import type {DatabaseOrTransaction} from "../../db";
import {MoneyDecimal} from "../../lib/money";
import {z} from "zod";
import {readOffloadSource} from "./offloadSubmittedSack";
import {savedSackOffloadEventSchema} from "./assertPriorSackOffloadsTx";
import {reconcileSackBookValue} from "./retailSackBookValue.mjs";

const id=z.number().int().positive();
const headerSchema=z.object({kind:z.literal("total"),value:z.string(),rows:z.number().int().nonnegative(),negativeRows:z.number().int().nonnegative()});
const stockSchema=z.object({kind:z.literal("stock"),variantId:id,locationId:id,quantity:z.string(),averageCost:z.string()});
const sackSchema=z.object({kind:z.literal("sack"),id,metadata:z.record(z.string(),z.unknown())});
const eventSchema=z.object({kind:z.literal("event"),id,referenceId:z.string(),metadata:z.record(z.string(),z.unknown())});
const snapshotSchema=z.discriminatedUnion("kind",[headerSchema,stockSchema,sackSchema,eventSchema]);
export async function readSackAwareRetailValue(executor:DatabaseOrTransaction,companyId:number){
 const result=await executor.execute(sql`
  WITH sacks AS MATERIALIZED (
    SELECT id,metadata FROM retail_stock_operations
     WHERE company_id=${companyId} AND operation_type='pending_sack' AND metadata->>'status'='submitted'
  ), tracked_keys AS (
    SELECT DISTINCT (piece->>'variantId')::int AS variant_id,(piece->>'locationId')::int AS location_id
     FROM sacks CROSS JOIN LATERAL jsonb_array_elements(sacks.metadata->'batches') AS batch(piece)
     WHERE piece->>'status' IN ('receiving','available')
  ), stock AS MATERIALIZED (
    SELECT variant_id,location_id,quantity,average_cost FROM retail_variant_inventory WHERE company_id=${companyId}
  )
  SELECT jsonb_build_object('kind','total','value',COALESCE(SUM(quantity*average_cost),0)::text,
     'rows',COUNT(*)::int,'negativeRows',COUNT(*) FILTER(WHERE quantity<0)::int) AS payload FROM stock
  UNION ALL
  SELECT jsonb_build_object('kind','stock','variantId',stock.variant_id,'locationId',stock.location_id,
    'quantity',stock.quantity::text,'averageCost',stock.average_cost::text)
    FROM stock JOIN tracked_keys USING(variant_id,location_id)
  UNION ALL
  SELECT jsonb_build_object('kind','sack','id',id,'metadata',metadata) FROM sacks
  UNION ALL
  SELECT jsonb_build_object('kind','event','id',op.id,'referenceId',op.reference_id,'metadata',op.metadata)
    FROM retail_stock_operations op JOIN sacks ON op.reference_id=sacks.id::text
    WHERE op.company_id=${companyId} AND op.operation_type='sack_offload'
 `);
 const records=result.rows.map(row=>snapshotSchema.parse(row.payload));
 const header=records.find(row=>row.kind==="total");
 if(!header)throw Error("Retail stock valuation snapshot missing");
 const sacks=records.filter(row=>row.kind==="sack");
 if(!sacks.length)return {value:new MoneyDecimal(header.value),rows:header.rows,negativeRows:header.negativeRows};
 const events=new Map<number,z.infer<typeof savedSackOffloadEventSchema>[]>();
 for(const row of records.filter(row=>row.kind==="event")){
   const event=savedSackOffloadEventSchema.parse(row.metadata);
   if(event.operationId!==row.id||String(event.sackId)!==row.referenceId)throw Error("Offload snapshot identity mismatch");
   const group=events.get(event.sackId)??[];group.push(event);events.set(event.sackId,group);
 }
 const valuation=reconcileSackBookValue(header.value,records.filter(row=>row.kind==="stock"),
   sacks.map(row=>({sackId:row.id,sack:readOffloadSource(row.id,row.metadata),
    events:(events.get(row.id)??[]).sort((a,b)=>a.operationId-b.operationId)})));
 return {value:new MoneyDecimal(valuation.value),rows:header.rows,negativeRows:header.negativeRows,
   sackValuation:{trackedExactValue:valuation.trackedExactValue,trackedBookedValue:valuation.trackedBookedValue,
     projectionResidual:valuation.projectionResidual,submittedSacks:sacks.length}};
}
