import {and,eq,sql} from "drizzle-orm";
import {retailStockOperations} from "@shared/schema";
import type {DbTransaction} from "../../db";

/** A legacy writer must not mutate an aggregate row containing tracked pieces.
 * The caller already holds the inventory row lock. Batch-aware writers use the
 * explicit sack path; do not infer provenance from the catalog average. */
export async function assertNoLiveSackStockTx(tx:DbTransaction,companyId:number,variantId:number,locationId?:number){
 const match=locationId===undefined?{variantId}:{variantId,locationId};
 const receiving=JSON.stringify([{...match,status:"receiving"}]);
 const available=JSON.stringify([{...match,status:"available"}]);
 const [row]=await tx.select({id:retailStockOperations.id}).from(retailStockOperations).where(and(
  eq(retailStockOperations.companyId,companyId),eq(retailStockOperations.operationType,"pending_sack"),
  sql`${retailStockOperations.metadata}->>'status'='submitted'`,
  sql`((${retailStockOperations.metadata}->'batches') @> ${receiving}::jsonb OR
        (${retailStockOperations.metadata}->'batches') @> ${available}::jsonb)`
 )).limit(1);
 if(row)throw Error("This stock contains tracked sack pieces. Use the sack-aware movement workflow; ordinary stock edits and transfers are not enabled for tracked stock.");
}
