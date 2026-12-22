import { reversePristineExcelReceiptTx } from "./reversePristineExcelReceiptTx";
import { reversePeriodicLinkedReceiptTx } from "./reversePeriodicLinkedReceiptTx";
import { redateGitLinkedReceiptTx } from "./redateGitLinkedReceiptTx";
import { redatePeriodicLinkedReceiptTx } from "./redatePeriodicLinkedReceiptTx";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { and,eq,sql } from "drizzle-orm";
import { db } from "../../db";
import { intercompanyDestinationReceipts } from "@shared/schema";
import { withDurableFinancialOperation, financialOperationFingerprint } from "../accounting/durableFinancialOperation";
import { applyInitialLinkedReceiptCorrectionTx } from "./applyInitialLinkedReceiptCorrectionTx";
import { restoreLinkedReceiptTx } from "./restoreLinkedReceiptTx";
import { holdLinkedReceiptTx, loadLinkedReceiptHoldStateTx } from "./holdLinkedReceiptTx";
import { bindLinkedReceiptCorrectionAdapters } from "./linkedReceiptCorrectionAdapters";
import { assertTradeAccess, rejectEdit, withTradeScope, type EditIdentity } from "./tradeSync";
import { requireReceivingPairPermission } from "./receivingAccess";
import { isHistoricalOtwTradeTx } from "./payment-core/historicalOtwProvenance";
import { withCommittedHistoricalLifecycleTx } from "./historical-receipt/committedHistoricalLifecycleAuthority";

export type LinkedReceiptRequest = {
  action:"suspend"|"restore"|"correct-date"|"reverse";expectedVersion:number;expectedPostingDate:string;
  confirmedErroneousCharges?:boolean;
  postingDate?:string;reason:string;
};

export async function runLinkedReceiptCorrection(input:LinkedReceiptRequest & {
  receiptId:number;requestKey:string;currentDay:string;
},actor:EditIdentity) {
  // Never take the destination company or acting user from the request body.
  const companyId=actor.initiatingCompanyId;
  const [reference]=await db.select({tradeId:intercompanyDestinationReceipts.tradeId})
    .from(intercompanyDestinationReceipts).where(and(eq(intercompanyDestinationReceipts.id,input.receiptId),
      eq(intercompanyDestinationReceipts.destinationCompanyId,companyId))).limit(1);
  if(!reference) rejectEdit("Linked receipt not found in the active company","IC_RECEIPT_NOT_FOUND",404);
  const trade=await assertTradeAccess(reference.tradeId,actor);
  if(trade.destinationCompanyId!==companyId) rejectEdit("Correct the offload from its receiving company","IC_RECEIPT_COMPANY",403);
  await requireReceivingPairPermission(trade,actor);
  const {currentDay,requestKey,...intent}=input;
  const postingDate=intent.postingDate??currentDay;
  if(postingDate>currentDay) rejectEdit("Offload corrections cannot be posted in the future","IC_RECEIPT_DATE",422);
  return withTradeScope(actor,[trade.sourceCompanyId],()=>withDurableFinancialOperation(
    {companyId,operationName:"container.linked-receipt-correction",idempotencyKey:requestKey,
      requestFingerprint:financialOperationFingerprint({method:"POST",path:`/api/offloads/-${input.receiptId}/toggle-optional`,companyId,body:intent})},
    async tx=>{
      const dependencies=bindLinkedReceiptCorrectionAdapters(tx);
      const act={ userId:actor.actorUserId,reason:input.reason };
      const execute=async ()=>{
        const [v2] = (await tx.execute<{ received: boolean; dateOnlyApplied: boolean }>(sql`
          SELECT EXISTS (
            SELECT 1 FROM public.intercompany_audit_events a
            WHERE a.event_key='ic-destination-stock-received:'||${input.receiptId}::text
              AND a.event_type='intercompany-destination-stock-received'
              AND a.relationship_id=${trade.relationshipId} AND a.source_company_id=${trade.sourceCompanyId}
              AND a.payload->>'stockEvidenceVersion'='linked-receipt-stock-v2'
          ) AS received, EXISTS (
            SELECT 1 FROM public.intercompany_audit_events a
            WHERE a.event_key='ic-linked-receipt-lifecycle:'||${input.receiptId}::text||':2'
              AND a.event_type='intercompany-linked-receipt-lifecycle'
              AND a.relationship_id=${trade.relationshipId} AND a.source_company_id=${trade.sourceCompanyId}
              AND a.payload->>'mode'='git-v2-date-only'
          ) AS "dateOnlyApplied"
        `)).rows;
        if (v2?.dateOnlyApplied) {
          rejectEdit("This offload already received its one-time date-only correction. Stock and holds require a separately verified workflow.","IC_RECEIPT_DATE_ONLY_COMPLETE");
        }

        if (input.action === "reverse") {
          if (!historical) {
            return reversePristineExcelReceiptTx(tx, trade, actor, {
              receiptId: input.receiptId, expectedVersion: input.expectedVersion,
              expectedPostingDate: input.expectedPostingDate, businessDay: await companyBusinessDate(companyId, tx),
              confirmedErroneousCharges: input.confirmedErroneousCharges === true, reason: input.reason,
            });
          }
          return reversePeriodicLinkedReceiptTx(tx, {
            companyId, receiptId: input.receiptId, expectedVersion: input.expectedVersion,
            expectedPostingDate: input.expectedPostingDate, businessDay: await companyBusinessDate(companyId, tx),
            confirmedErroneousCharges: input.confirmedErroneousCharges === true, actor: act,
          });
        }

        // Periodic receipts use the legacy stock-and-charge suspension policy.
        if(input.action==="suspend") {
          return holdLinkedReceiptTx(tx,{companyId,receiptId:input.receiptId,
            expectedVersion:input.expectedVersion,action:"suspend",businessDate:await companyBusinessDate(companyId,tx),expectedPostingDate:input.expectedPostingDate,actor:act});
        }
        if(input.action==="restore") {
          const current=await loadLinkedReceiptHoldStateTx(tx,{companyId,receiptId:input.receiptId});
          if(current.state==="suspended"&&current.hold) {
            return holdLinkedReceiptTx(tx,{companyId,receiptId:input.receiptId,
              expectedVersion:input.expectedVersion,action:"restore",businessDate:await companyBusinessDate(companyId,tx),expectedPostingDate:input.expectedPostingDate,actor:act});
          }
          return restoreLinkedReceiptTx(tx,{companyId,receiptId:input.receiptId,
            expectedVersion:input.expectedVersion,expectedPostingDate:input.expectedPostingDate,postingDate,actor:act},dependencies);
        }
        const current=await loadLinkedReceiptHoldStateTx(tx,{companyId,receiptId:input.receiptId});
        if(current.basis==="historical-periodic") {
          return redatePeriodicLinkedReceiptTx(tx,{...intent,companyId,postingDate,
            businessDay:await companyBusinessDate(companyId,tx),actor:act},current);
        }
        if(current.basis==="git" && v2?.received) {
          return redateGitLinkedReceiptTx(tx,{...intent,companyId,postingDate,
            businessDay:await companyBusinessDate(companyId,tx),actor:act},current);
        }
        return applyInitialLinkedReceiptCorrectionTx(tx,{...intent,action:"correct-date",companyId,
          correctionDate:intent.expectedPostingDate,replacementDate:postingDate,actor:act},dependencies);
      };
      const historical=await isHistoricalOtwTradeTx(tx,trade.id);
      const result=historical
        ? await withCommittedHistoricalLifecycleTx(tx,trade,actor,"receipt-correction",execute)
        : await execute();
      return {value:result};
    }
  ));
}
