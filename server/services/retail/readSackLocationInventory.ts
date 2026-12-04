import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { companies,locations,retailStockOperations } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { db } from "../../db";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { pendingSackLineSchema } from "./retailPendingSackService";
import { readSubmittedSack } from "./retailSackBatchModel";
import { projectSackLocationInventory,type SackLocationSource } from "./retailSackLocationProjection.mjs";

const id=z.coerce.number().int().positive().max(2147483647);
const label=z.string().trim().min(1).max(240).optional();
export const sackLocationQuerySchema=z.strictObject({
 companyId:id.optional(),sackId:id.optional(),supplierId:id.optional(),locationId:id.optional(),sackReference:z.string().trim().min(1).max(191).optional(),
 status:z.enum(["remaining","all","receiving","available","sold","discarded","in_transit"]).default("remaining"),
 search:label,category:label,brand:label,size:label,color:label,
 offset:z.coerce.number().int().min(0).max(500000).default(0),limit:z.coerce.number().int().min(1).max(100).default(50),
});
const historyMeta=z.object({
 sackCode:z.string().min(1).optional(),invoiceDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
 contents:z.array(pendingSackLineSchema).max(50000),
}).passthrough();

export function asSackLocationSource(sackId:number,metadata:unknown):SackLocationSource{
 const sack=readSubmittedSack(sackId,metadata);
 const history=historyMeta.parse(metadata);
 return {sackId,sackReference:sack.sackReference,sackCode:history.sackCode??`SACK-ID-${sackId}`,
  supplierId:sack.supplierId,receivedDate:history.invoiceDate,version:sack.version,locationId:sack.locationId,
  allocation:sack.allocation,contents:history.contents,batches:sack.batches};
}

/** Read exact quantities by source sack and current range location. Legacy
 * supplier receipt matching is deliberately a separate catalog view. */
export async function readSackLocationInventory(companyId:number,raw:unknown){
 const filters=sackLocationQuerySchema.parse(raw);
 if(filters.companyId!==undefined&&filters.companyId!==companyId)throw Error("Active company changed; reopen Location Inventory");
 return db.transaction(async tx=>{
  await assertTransactionCompanyScope(tx,companyId);
  const [company]=await tx.select({id:companies.id}).from(companies).where(and(eq(companies.id,companyId),eq(companies.companyType,"retail"),eq(companies.active,true))).limit(1);
  if(!company)throw Error("Active Retail company required");
  if(filters.locationId){
   const [location]=await tx.select({id:locations.id}).from(locations).where(and(eq(locations.companyId,companyId),eq(locations.id,filters.locationId))).limit(1);
   if(!location)throw Error("Location does not belong to this company");
  }
  if(filters.supplierId){
   const [supplier]=await tx.select({id:companyScopedSuppliers.id}).from(companyScopedSuppliers).where(and(eq(companyScopedSuppliers.companyId,companyId),eq(companyScopedSuppliers.id,filters.supplierId))).limit(1);
   if(!supplier)throw Error("Supplier does not belong to this company");
  }
  const conditions=[eq(retailStockOperations.companyId,companyId),eq(retailStockOperations.operationType,"pending_sack"),
   sql`${retailStockOperations.metadata}->>'status'='submitted'`];
  if(filters.sackId)conditions.push(eq(retailStockOperations.id,filters.sackId));
  if(filters.supplierId)conditions.push(sql`${retailStockOperations.metadata}->>'supplierId'=${String(filters.supplierId)}`);
  if(filters.sackReference)conditions.push(sql`(lower(trim(${retailStockOperations.metadata}->>'sackReference'))=lower(${filters.sackReference})
   OR lower(trim(COALESCE(${retailStockOperations.metadata}->>'sackCode','SACK-ID-'||${retailStockOperations.id}::text)))=lower(${filters.sackReference}))`);
  // Narrow the source set by actual current/last range location, not by the
  // original receiving location. Invalid or empty range arrays are still
  // included for validation, never silently treated as zero stock.
  if(filters.locationId)conditions.push(sql`(CASE WHEN jsonb_typeof(${retailStockOperations.metadata}->'batches')='array'
    THEN jsonb_array_length(${retailStockOperations.metadata}->'batches')=0 OR
      (${retailStockOperations.metadata}->'batches') @> jsonb_build_array(jsonb_build_object('locationId',${filters.locationId}::integer))
    ELSE TRUE END)`);
  // Limit source material, not output totals. Refuse over-broad queries instead
  // of silently calculating a partial inventory. A reference always narrows it.
  const records=await tx.select({id:retailStockOperations.id,metadata:retailStockOperations.metadata})
   .from(retailStockOperations).where(and(...conditions)).orderBy(desc(retailStockOperations.id)).limit(501);
  if(records.length>500)throw Error("Select a location, sack reference or supplier to narrow this inventory view (maximum 500 source sacks per query)");
  let ranges=0;
  const sources=records.map(row=>{
   const source=asSackLocationSource(row.id,row.metadata);
   ranges+=source.batches.length;
   if(ranges>250000)throw Error("Select a smaller set of sacks to review exact inventory (maximum 250,000 ranges per query)");
   return source;
  });
  // Metadata contains immutable original descriptions; never drop sold or
  // archived products by joining against only the live product catalog.
  const result=projectSackLocationInventory(sources,filters);
  return {...result,source:"sack-batches" as const,legacyStockIncluded:false,asOf:new Date().toISOString()};
 });
}
export const sackInventoryOptionsSchema=z.strictObject({
 companyId:id.optional(),search:z.string().trim().max(191).optional(),offset:z.coerce.number().int().min(0).max(500000).default(0),
 limit:z.coerce.number().int().min(1).max(100).default(50),
});
export async function listSackInventoryOptions(companyId:number,raw:unknown){
 const input=sackInventoryOptionsSchema.parse(raw);
 if(input.companyId!==undefined&&input.companyId!==companyId)throw Error("Active company changed; reopen Location Inventory");
 const filters=[eq(retailStockOperations.companyId,companyId),eq(retailStockOperations.operationType,"pending_sack"),
  sql`${retailStockOperations.metadata}->>'status'='submitted'`];
 if(input.search)filters.push(sql`(strpos(lower(COALESCE(${retailStockOperations.metadata}->>'sackReference','')),lower(${input.search}))>0
  OR strpos(lower(COALESCE(${retailStockOperations.metadata}->>'sackCode','SACK-ID-'||${retailStockOperations.id}::text)),lower(${input.search}))>0)`);
 const records=await db.select({id:retailStockOperations.id,
  reference:sql<string>`${retailStockOperations.metadata}->>'sackReference'`,
  code:sql<string>`COALESCE(${retailStockOperations.metadata}->>'sackCode','SACK-ID-'||${retailStockOperations.id}::text)`,
  supplierId:sql<string>`${retailStockOperations.metadata}->>'supplierId'`,
 }).from(retailStockOperations).where(and(...filters)).orderBy(desc(retailStockOperations.id)).limit(input.limit+1).offset(input.offset);
 return {rows:records.slice(0,input.limit).map(row=>({...row,supplierId:Number(row.supplierId)})),
  nextOffset:records.length>input.limit?input.offset+input.limit:null};
}
