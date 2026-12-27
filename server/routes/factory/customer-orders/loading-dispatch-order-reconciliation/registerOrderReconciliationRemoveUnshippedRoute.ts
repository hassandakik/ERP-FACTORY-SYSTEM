// Extracted from ./loadingDispatchOrderReconciliationRoutes.ts
import type { Express } from "express";
import { and, eq, inArray, sql } from "drizzle-orm";
import { requireAuth } from "../../../../auth";
import { validateRequest } from "../../../../lib/validateRequest";
import { removeUnshippedInput } from "../shared/loadingDispatchWriteSchemas";
import { db } from "../../../../db";
import { recalculateOrderTotals } from "../../../../services/factory/helpers/factoryRecordHelpers";
import { acquireProformaCapacityTransactionLock } from "../../../../services/factory/customer-orders/proformaCapacityConcurrency";
import { reversePriorityAllocationForDeletedBaleTx } from "../../../../services/factory/customer-orders/priority-auto-allocation/priorityAutoAllocation";
import {
  PRIORITY_SCAN_LOCK_NAMESPACE,
  reactivateAutoCompletedPriorityLoadingsLockedTx,
} from "../../../../services/factory/customer-orders/priority-scan-queue/priorityScanQueue";
import { customerOrderBales, customerOrderBaleRemovals, factoryBales } from "@shared/schema";
import { isPostedDispatchBaleTx } from "../../../../services/factory/dispatchTripFinancialGuards";
import { assertFactoryDispatchReleaseReadyTx } from "../../../../services/factory/dispatchReleaseReadiness";
import {
  loadOrderDispatchReconciliationTx,
  readOrderDispatchApprovalTx,
  type OrderReconciliationScope,
} from "../../../../services/factory/customer-orders/loading-dispatch-order-reconciliation-data/loadingDispatchOrderReconciliationData";
import { path, access, scope, refusal, read, handle } from "./registerOrderReconciliationReadRoute";

// prettier-ignore
export function reason(body:unknown,min=10):string{
  const raw=(body as Record<string,unknown>|null)?.reason;
  if(typeof raw!=="string" || raw.trim().length<min || raw.trim().length>1000){
    return refusal("RECONCILIATION_REASON_REQUIRED","Enter an approval reason of 10–1,000 characters",400);
  }
  return raw.trim();
}
// prettier-ignore
export function expected(body:unknown):string{
  const value=(body as Record<string,unknown>|null)?.expectedFingerprint;
  if(typeof value!=="string" || !/^[0-9a-f]{64}$/.test(value)){
    return refusal("RECONCILIATION_PREVIEW_REQUIRED","Refresh the all-trucks reconciliation and confirm its exact fingerprint",400);
  }
  return value;
}
// prettier-ignore
export function supervisor(role:string):void{
  if(!["admin","owner","developer"].includes(role)){
    refusal("SUPERVISOR_REQUIRED","Only Admin, Owner and Developer can approve the final truck reconciliation",403);
  }
}
// prettier-ignore
export async function locks(tx:Parameters<Parameters<typeof db.transaction>[0]>[0],s:OrderReconciliationScope) {
  // Priority lock precedes order lock to match the existing loading correction
  // and prevent a priority auto-allocation from attaching new bales mid-review.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${PRIORITY_SCAN_LOCK_NAMESPACE},${s.companyId})`);
  const [order]=read(await tx.execute(sql`
    SELECT id,proforma_id_used AS "proformaIdUsed" FROM customer_orders
     WHERE company_id=${s.companyId} AND id=${s.orderId}
  `));
  if(!order) refusal("ORDER_NOT_FOUND","Pending Loading not found",404);
  if(order.proformaIdUsed){
    await acquireProformaCapacityTransactionLock(tx,{
      companyId:s.companyId,proformaId:Number(order.proformaIdUsed),
    });
  }
  const [locked]=read(await tx.execute(sql`
    SELECT id,status,deleted_at AS "deletedAt",invoice_number AS "invoiceNumber"
      FROM customer_orders
     WHERE company_id=${s.companyId} AND id=${s.orderId} FOR UPDATE
  `));
  if(!locked || locked.deletedAt || locked.invoiceNumber ||
     !["LOADING","PENDING_VERIFICATION"].includes(String(locked.status))){
    refusal("RECONCILIATION_ORDER_NOT_OPEN","Only unfinalized active Pending Loading orders can reconcile missing bales");
  }
  // All physical dispatches are locked in an unambiguous order. No closed trip
  // can reopen, scan or change closure between approval and transaction commit.
  await tx.execute(sql`
    SELECT id FROM factory_loading_dispatches
     WHERE company_id=${s.companyId} AND order_id=${s.orderId}
     ORDER BY id FOR UPDATE
  `);
}
// prettier-ignore
export async function writeEvent(
  tx:Parameters<Parameters<typeof db.transaction>[0]>[0],s:OrderReconciliationScope,
  eventType:string,reasonValue:string,details:Record<string,unknown>
){
  await tx.execute(sql`
    INSERT INTO factory_dispatch_financial_events
      (company_id,order_id,dispatch_id,financial_id,event_type,details,
       reason,actor_user_id,actor_username)
    VALUES (${s.companyId},${s.orderId},NULL,NULL,${eventType},
      ${JSON.stringify(details)}::jsonb,${reasonValue},${s.userId},${s.username})
  `);
}
// prettier-ignore
export function registerOrderReconciliationRemoveUnshippedRoute(app: Express): void {
  app.post(path+"/remove-unshipped",requireAuth,access,validateRequest(removeUnshippedInput),async(req,res)=>{
    try{
      const s=await scope(req);supervisor(s.role);
      const fp=expected(req.body);
      const why=reason(req.body);
      if(req.body?.confirm!==true || !Array.isArray(req.body?.orderBaleIds) ||
         req.body.orderBaleIds.length===0 || req.body.orderBaleIds.length>2000){
        refusal("RECONCILIATION_SELECTION_INVALID","Confirm one to 2,000 selected unshipped bales",400);
      }
      const ids=(req.body.orderBaleIds as unknown[]).map(Number);
      if(ids.some(n=>!Number.isSafeInteger(n)||n<1) || new Set(ids).size!==ids.length){
        refusal("RECONCILIATION_SELECTION_INVALID","Duplicate or invalid bale links were selected",400);
      }
      const output=await db.transaction(async tx=>{
        await assertFactoryDispatchReleaseReadyTx(tx,"RECONCILIATION");
        await locks(tx,s);
        if(await readOrderDispatchApprovalTx(tx,s)){
          refusal("RECONCILIATION_ALREADY_SIGNED","This order was already signed. A new reconciliation requires an authorized reversal.");
        }
        const before=(await loadOrderDispatchReconciliationTx(tx,s)).result;
        if(before.fingerprint!==fp) refusal("RECONCILIATION_CHANGED","Trucks, scans, prices or loading changed; refresh the comparison before removing bales");
        if(!before.trips.length || before.summary.openTrips>0 || before.unexpectedScans.length || before.duplicateScans.length){
          refusal("RECONCILIATION_TRIPS_UNRESOLVED","Finish and resolve all physical dispatches before adjusting unshipped Pending Loading");
        }
        const missing=new Map(before.missingBales.map(b=>[b.orderBaleId,b]));
        for(const id of ids){
          const b=missing.get(id);
          if(!b){
            refusal("RECONCILIATION_BALE_NOT_MISSING","One selected bale was scanned or is no longer an unshipped loading bale");
          }
          if(await isPostedDispatchBaleTx(tx,s.companyId,s.orderId,b.baleId)){
            refusal("RECONCILIATION_BALE_ALREADY_POSTED","A financially posted trip bale cannot be returned to stock");
          }
        }
        const links=await tx.select().from(customerOrderBales)
          .where(and(eq(customerOrderBales.orderId,s.orderId),inArray(customerOrderBales.id,ids)))
          .for("update");
        if(links.length!==ids.length) refusal("RECONCILIATION_CHANGED","Loading changed before approval; refresh");
        const physicalIds=links.map(l=>l.baleId);
        const active=read(await tx.execute(sql`
          SELECT bale_id FROM factory_loading_dispatch_scans
           WHERE company_id=${s.companyId} AND order_id=${s.orderId}
             AND bale_id IN (${sql.join(physicalIds.map(n=>sql`${n}`),sql`,`)})
             AND removed_at IS NULL LIMIT 1
        `));
        rejectLiveScans(active);
        const bales=await tx.select().from(factoryBales)
          .where(and(eq(factoryBales.companyId,s.companyId),inArray(factoryBales.id,physicalIds)))
          .for("update");
        if(bales.length!==physicalIds.length) refusal("RECONCILIATION_BALE_STOCK_MISSING","One selected physical bale is missing or no longer in this Factory company");
        // Legacy loadings reserve their linked bales as RESERVED_FOR_ORDER,
        // but V5 deliberately leaves linked bales as IN_STOCK. Both are valid
        // for a currently linked, physically UNLOADED bale. Never revive a
        // SOLD/DELETED/other state or free a bale shared by an active loading.
        if(bales.some(b=>!["RESERVED_FOR_ORDER","IN_STOCK"].includes(b.status))){
          refusal("RECONCILIATION_STOCK_OWNERSHIP_CHANGED",
            "An unshipped bale has an unexpected stock status; inspect its original loading and inventory");
        }
        const [otherOwner]=read(await tx.execute(sql`
          SELECT 1 FROM customer_order_bales cob
          JOIN customer_orders co ON co.id=cob.order_id AND co.company_id=${s.companyId}
          WHERE cob.bale_id IN (${sql.join(physicalIds.map(n=>sql`${n}`),sql`,`)})
            AND cob.order_id<>${s.orderId}
            AND co.deleted_at IS NULL AND co.status NOT IN ('CANCELLED')
          LIMIT 1
        `));
        rejectSharedOwnership(otherOwner);
        const removed=await tx.delete(customerOrderBales)
          .where(and(eq(customerOrderBales.orderId,s.orderId),inArray(customerOrderBales.id,ids)))
          .returning({id:customerOrderBales.id,baleId:customerOrderBales.baleId});
        verifyRemovalCount(removed, ids);
        const updated=await tx.update(factoryBales)
          .set({status:"IN_STOCK",updatedAt:new Date()})
          .where(and(eq(factoryBales.companyId,s.companyId),inArray(factoryBales.id,physicalIds)))
          .returning({id:factoryBales.id});
        verifyRestoredStockCount(updated, physicalIds);
        await tx.insert(customerOrderBaleRemovals).values(bales.map(b=>({
          orderId:s.orderId,baleId:b.id,referenceNumber:b.referenceNumber,
          articleCode:b.articleCode||null,productName:b.productName||null,
          weightKg:b.weightKg,removedByUserId:s.userId,removedByUsername:s.username,
        })));
        await recalculateOrderTotals(tx,s.orderId);
        // For active LOADING/PENDING_VERIFICATION there is no finalized invoice
        // or ORDER_VERIFIED daybook to rewrite. Do not call syncOrderTotalsTx,
        // which would invoke legacy full-invoice posting on a posted dispatch.
        for(const row of removed){
          await reversePriorityAllocationForDeletedBaleTx(tx,{
            companyId:s.companyId,baleId:row.baleId,detachedOrderId:s.orderId,
            actor:s.username,actorId:s.userId,
            reason:"Phase 7 approved unshipped dispatch reconciliation",
            deferQueueRecovery:true,
          });
        }
        await reactivateAutoCompletedPriorityLoadingsLockedTx(tx,s.companyId,[s.orderId]);
        const after=(await loadOrderDispatchReconciliationTx(tx,s)).result;
        await writeEvent(tx,s,"ORDER_UNSHIPPED_BALES_REMOVED",why,{
          orderBaleIds:ids,baleIds:physicalIds,references:bales.map(b=>b.referenceNumber),
          originalFingerprint:fp,newFingerprint:after.fingerprint,
          removedCount:removed.length,remainingUnshipped:after.summary.unshippedBales,
        });
        return {removed:removed.length,remainingUnshipped:after.summary.unshippedBales,
          fingerprint:after.fingerprint,ready:after.ready};
      });
      res.set("Cache-Control","private, no-store");
      return res.json(output);
    }catch(error){return handle(res,error);}
  });
}

function rejectLiveScans(active: Record<string, unknown>[]) {
  if (active.length)
    refusal(
      "RECONCILIATION_BALE_ALREADY_SCANNED",
      "A selected bale has a live physical scan and cannot be returned to stock"
    );
}

function rejectSharedOwnership(otherOwner: Record<string, unknown> | undefined) {
  if (otherOwner) {
    refusal(
      "RECONCILIATION_BALE_SHARED_WITH_OTHER_LOADING",
      "The selected bale also belongs to another active loading; release requires inventory reconciliation"
    );
  }
}

function verifyRemovalCount(removed: { id: number; baleId: number }[], ids: number[]) {
  if (removed.length !== ids.length) refusal("RECONCILIATION_CHANGED", "One selected bale was removed concurrently");
}

function verifyRestoredStockCount(updated: { id: number }[], physicalIds: number[]) {
  if (updated.length !== physicalIds.length)
    refusal("RECONCILIATION_STOCK_UPDATE_FAILED", "Could not restore every unshipped bale to stock");
}
