import {and,eq,isNull} from "drizzle-orm";
import {accountingPostingRequests,ledgerAccounts,voucherEntries} from "@shared/schema";
import type {DbTransaction} from "../../db";
import {MoneyDecimal} from "../../lib/money";
import {lockVoucherTx,liveReversalOfTx} from "../accounting/voucherCorrectionHelpers";
import {z} from "zod";
import {assertOriginalSackReceiptAssetTx} from "./assertSackPendingAssetTx";

const submissionEvidence=z.object({
 receivingAccountId:z.number().int().positive(),reclassificationVoucherId:z.number().int().positive().nullable(),
 pendingAccountId:z.number().int().positive().nullable(),locationId:z.number().int().positive(),
 supplierId:z.number().int().positive(),voucherId:z.number().int().positive().nullable(),
 invoiceDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
 baseTotal:z.string().regex(/^\d{1,14}(?:\.\d{1,6})?$/),
 submittedDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export async function assertSubmittedSackAssetTx(tx:DbTransaction,companyId:number,sackId:number,raw:unknown,receivingAccountId:number){
 const meta=submissionEvidence.parse(raw);
 await assertOriginalSackReceiptAssetTx(tx,companyId,sackId,meta);
 if(meta.receivingAccountId!==receivingAccountId)throw Error("Receiving inventory account changed since submission; reconcile before offloading");
 const [asset]=await tx.select({id:ledgerAccounts.id,code:ledgerAccounts.code}).from(ledgerAccounts).where(and(
   eq(ledgerAccounts.companyId,companyId),eq(ledgerAccounts.id,receivingAccountId),
   eq(ledgerAccounts.active,true),eq(ledgerAccounts.accountType,"Asset"),isNull(ledgerAccounts.deletedAt)
 )).limit(1);
 if(!asset||asset.code==="RETAIL-PENDING-SACK"||receivingAccountId===meta.pendingAccountId)throw Error("Receiving inventory account is not an active non-pending company asset");
 const total=new MoneyDecimal(meta.baseTotal).toDecimalPlaces(2);
 const [marker]=await tx.select().from(accountingPostingRequests).where(and(
   eq(accountingPostingRequests.companyId,companyId),
   eq(accountingPostingRequests.idempotencyKey,`retail-sack-submission:${sackId}`)
 )).limit(1);
 if(total.isZero()){
   if(marker||meta.reclassificationVoucherId!==null)throw Error("Zero-cost sack has unexpected reclassification evidence");
   return;
 }
 if(!marker||marker.sourceType!=="retail-sack-submission"||marker.sourceId!==String(sackId)||
   marker.voucherId!==meta.reclassificationVoucherId||!meta.reclassificationVoucherId||
   !meta.pendingAccountId||meta.pendingAccountId===receivingAccountId)throw Error("Sack submission posting identity is missing");
 const voucher=await lockVoucherTx(tx,meta.reclassificationVoucherId,companyId);
 if(voucher.deletedAt||voucher.optional||!voucher.postedByEngine||voucher.reversalOfVoucherId||
    voucher.sourceModule!=="Retail"||voucher.voucherType!=="Journal"||voucher.currency!=="USD"||
    voucher.voucherNumber!==`RETAIL-SACK-SUB-${sackId}`||voucher.locationId!==meta.locationId||
    String(voucher.voucherDate).slice(0,10)!==meta.submittedDate||
    !new MoneyDecimal(voucher.totalAmount).eq(total)||await liveReversalOfTx(tx,companyId,voucher.id))
   throw Error("Receiving inventory journal is missing, changed or reversed");
 const entries=await tx.select().from(voucherEntries).where(and(
   eq(voucherEntries.companyId,companyId),eq(voucherEntries.voucherId,voucher.id)
 )).for("update");
 const amount=(v:string|null)=>new MoneyDecimal(v??"0");
 const debit=entries.find(e=>e.ledgerAccountId===receivingAccountId);
 const credit=entries.find(e=>e.ledgerAccountId===meta.pendingAccountId);
 if(entries.length!==2||entries.some(e=>e.supplierId!==null||e.bankAccountId!==null||e.customerId!==null||
   e.fixedAssetId!==null||e.employeeId!==null||e.factorySupplierId!==null)||
   !debit||!credit||!amount(debit.debitAmount).eq(total)||!amount(debit.creditAmount).isZero()||
   !amount(credit.creditAmount).eq(total)||!amount(credit.debitAmount).isZero())
   throw Error("Submission journal no longer reconciles to the exact sack asset");
}
