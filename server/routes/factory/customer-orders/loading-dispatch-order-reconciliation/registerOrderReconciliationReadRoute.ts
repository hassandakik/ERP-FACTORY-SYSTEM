// Extracted from ./loadingDispatchOrderReconciliationRoutes.ts
import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { requireAuth } from "../../../../auth";
import { db } from "../../../../db";
import { getFactoryAccessState, requireFactoryTabAccess } from "../../../../lib/factoryAccessControl";
import { logger } from "../../../../lib/logger";
import { parseId } from "../../../../lib/parseId";
import { resultRows } from "../../../../lib/queryResult";
import { DispatchReleaseNotReadyError } from "../../../../services/factory/dispatchReleaseReadiness";
import { OrderReconciliationError } from "../../../../services/factory/customer-orders/loading-dispatch-order-reconciliation-data/loadingDispatchOrderReconciliationModel";
import {
  loadOrderDispatchReconciliationTx,
  type OrderReconciliationScope,
} from "../../../../services/factory/customer-orders/loading-dispatch-order-reconciliation-data/loadingDispatchOrderReconciliationData";
import { sendHttpError } from "../../../../lib/httpHandlers";

// prettier-ignore
export const path="/api/factory/customer-orders/:id/loading-dispatches/order-reconciliation";
// prettier-ignore
export const access=requireFactoryTabAccess("factory/invoicing","hide_invoicing_loadings_tab");
export const read = (v: unknown) => resultRows(v);
// Explicitly typed so TypeScript narrows after a refusal (an inferred arrow type does not).
// prettier-ignore
export const refusal:(code:string,message:string,status?:number)=>never=(code,message,status=409)=>{throw new OrderReconciliationError(code,message,status);};
// prettier-ignore
export async function scope(req:Request):Promise<OrderReconciliationScope & {role:string}>{
  const state=await getFactoryAccessState(req);
  if(!state?.hasFactoryAccess) return refusal("FACTORY_ACCESS_REQUIRED","Factory access required",403);
  const orderId=parseId(req.params.id);
  if(orderId===null) return refusal("INVALID_ORDER_ID","Invalid Pending Loading",400);
  return {companyId:state.companyId,orderId,userId:String(state.userId),
    username:String(req.session.username||state.userId),role:state.role.toLowerCase()};
}
// prettier-ignore
export function handle(res:Response,error:unknown) {
  if(error instanceof DispatchReleaseNotReadyError){
    return res.status(error.status).json({code:error.code,message:error.message,missing:error.report.missing});
  }
  if(error instanceof OrderReconciliationError){
    return res.status(error.status).json({code:error.code,message:error.message});
  }
  if(["42P01","42703"].includes(String((error as {code?:string}|null)?.code))){
    return res.status(503).json({
      code:"RECONCILIATION_SQL_PENDING",
      message:"Phase 7 financial reconciliation needs the saved TablePlus schema and approval fields. No SQL has been run.",
    });
  }
  logger.error("Factory all-truck reconciliation failed",{error});
  return sendHttpError(res, error, { code: "RECONCILIATION_ERROR", message: "Unable to process this all-truck reconciliation" });
}
// prettier-ignore
export function registerOrderReconciliationReadRoute(app: Express): void {
  app.get(path,requireAuth,access,async(req,res)=>{
    try{
      const s=await scope(req);
      const snapshot=await db.transaction(async tx=>{
        await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`);
        const current=await loadOrderDispatchReconciliationTx(tx,s);
        const [invoice]=read(await tx.execute(sql`
          SELECT c.status,c.invoice_number AS "invoiceNumber",
                 c.finalization_details AS "finalization",
                 o.invoice_number AS "orderInvoice"
            FROM factory_dispatch_order_consolidations c
            JOIN customer_orders o ON o.id=c.order_id AND o.company_id=c.company_id
           WHERE c.company_id=${s.companyId} AND c.order_id=${s.orderId} LIMIT 1
        `));
        const details=invoice?.finalization;
        const finalized=Boolean(current.stored &&
          current.orderStatus==="FINALIZED" && invoice?.status==="FINALIZED" &&
          invoice?.invoiceNumber===invoice?.orderInvoice &&
          details && typeof details==="object" &&
          (details as Record<string,unknown>).customerReceivableReposted===false);
        return {...current,finalized};
      });
      res.set("Cache-Control","private, no-store");
      return res.json({
        orderId:s.orderId,loadingStatus:snapshot.orderStatus,
        ...snapshot.result,
        // The physical source's status becomes FINALIZED and each trip moves
        // POSTED -> CONSOLIDATED in Phase 8, intentionally changing the live
        // Phase 7 preview fingerprint. Its original signed fingerprint and
        // immutable finalization are the authority after finalizing.
        ...(snapshot.finalized&&snapshot.stored?{blockingReasons:[],fingerprint:snapshot.stored.fingerprint}:{ }),
        approval:snapshot.stored,
        approvalCurrent:Boolean(snapshot.stored &&
          (snapshot.finalized || snapshot.stored.fingerprint===snapshot.result.fingerprint)),
        canApprove:["admin","owner","developer"].includes(s.role) &&
          snapshot.result.ready && !snapshot.stored,
      });
    }catch(error){return handle(res,error);}
  });
}
