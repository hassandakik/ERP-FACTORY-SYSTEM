/** Check the actual original pending receipt, not merely its saved voucher ID. */
import { and,eq,isNull } from "drizzle-orm";
import { accountingPostingRequests,ledgerAccounts,voucherEntries } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { lockVoucherTx,liveReversalOfTx } from "../accounting/voucherCorrectionHelpers";
import { RETAIL_PENDING_SACK_ACCOUNT } from "./retailPendingSackService";

type OriginalReceiptEvidence={
  supplierId:number;locationId:number;baseTotal:string;voucherId:number|null;pendingAccountId:number|null;invoiceDate:string;
};

/** Pending-only check also prevents a second receiving reclassification. */
export async function assertSackPendingAssetTx(tx:DbTransaction,companyId:number,sackId:number,meta:OriginalReceiptEvidence){
  const [priorSubmission]=await tx.select({id:accountingPostingRequests.voucherId}).from(accountingPostingRequests).where(and(
    eq(accountingPostingRequests.companyId,companyId),
    eq(accountingPostingRequests.idempotencyKey,`retail-sack-submission:${sackId}`)
  )).limit(1);
  if(priorSubmission)throw Error("Pending sack already has a reclassification posting; reconcile before submitting");
  await assertOriginalSackReceiptAssetTx(tx,companyId,sackId,meta);
}

/** The original receipt remains authoritative even after submission/offload. */
export async function assertOriginalSackReceiptAssetTx(tx:DbTransaction,companyId:number,sackId:number,meta:OriginalReceiptEvidence,requireUsd=false){
  const total=new MoneyDecimal(meta.baseTotal);
  const [marker]=await tx.select().from(accountingPostingRequests).where(and(
    eq(accountingPostingRequests.companyId,companyId),
    eq(accountingPostingRequests.idempotencyKey,`retail-pending-sack:${companyId}:${sackId}`)
  )).limit(1);
  if(total.isZero()){
    if(marker||meta.voucherId!==null||meta.pendingAccountId!==null)throw Error("Zero-cost sack has unexpected accounting evidence");
    return;
  }
  if(!meta.voucherId||!meta.pendingAccountId||!marker||marker.voucherId!==meta.voucherId||
      marker.sourceType!=="retail-pending-sack"||marker.sourceId!==String(sackId)){
    throw Error("Original pending sack posting identity is missing or inconsistent");
  }
  const voucher=await lockVoucherTx(tx,meta.voucherId,companyId);
  if(voucher.deletedAt||voucher.optional||!voucher.postedByEngine||voucher.reversalOfVoucherId||
      voucher.voucherType!=="Journal"||voucher.sourceModule!=="Retail"||
      voucher.voucherNumber!==`RETAIL-SACK-${sackId}`||voucher.locationId!==meta.locationId||
      String(voucher.voucherDate).slice(0,10)!==meta.invoiceDate||
      await liveReversalOfTx(tx,companyId,voucher.id)){
    throw Error("Original pending sack voucher is unavailable or reversed");
  }
  const [account]=await tx.select().from(ledgerAccounts).where(and(
    eq(ledgerAccounts.companyId,companyId),eq(ledgerAccounts.id,meta.pendingAccountId),
    eq(ledgerAccounts.active,true),isNull(ledgerAccounts.deletedAt)
  )).limit(1);
  if(!account||account.accountType!=="Asset"||account.code!==RETAIL_PENDING_SACK_ACCOUNT)
    throw Error("Pending sack inventory account is not the active registered asset");
  const entries=await tx.select().from(voucherEntries).where(and(
    eq(voucherEntries.companyId,companyId),eq(voucherEntries.voucherId,voucher.id)
  )).for("update");
  if(entries.length!==2)throw Error("Pending sack journal must contain exactly two original sides");
  const asset=entries.find(e=>e.ledgerAccountId===meta.pendingAccountId&&e.supplierId===null);
  const payable=entries.find(e=>e.supplierId===meta.supplierId);
  const zero=(v:unknown)=>v!==null&&v!==undefined&&new MoneyDecimal(String(v)).isZero();
  const cents=total.toDecimalPlaces(2);
  const otherTarget=(entry:typeof entries[number])=>entry.bankAccountId!==null||entry.fixedAssetId!==null||entry.employeeId!==null||entry.customerId!==null||entry.factorySupplierId!==null;
  if(requireUsd&&(voucher.currency!=="USD"||!new MoneyDecimal(voucher.exchangeRate??"-1").eq(1)||
    entries.some(e=>e.transactionCurrency!=="USD"||e.rateConvention!=="IDENTITY"||!new MoneyDecimal(e.historicalExchangeRate??"-1").eq(1)||
      !new MoneyDecimal(e.transactionDebitAmount??"-1").eq(e.baseDebitAmount??"-2")||
      !new MoneyDecimal(e.transactionCreditAmount??"-1").eq(e.baseCreditAmount??"-2"))))throw Error("Original supplier posting is not the frozen USD Factory payable");
  if(!asset||!payable||asset.id===payable.id||otherTarget(asset)||otherTarget(payable)||
    payable.ledgerAccountId!==null||
    !new MoneyDecimal(asset.baseDebitAmount??"-1").eq(total)||
    !new MoneyDecimal(payable.baseCreditAmount??"-1").eq(total)||
    !zero(asset.baseCreditAmount)||!zero(payable.baseDebitAmount)||
    !new MoneyDecimal(asset.debitAmount??"-1").eq(cents)||
    !new MoneyDecimal(payable.creditAmount??"-1").eq(cents)||
    !zero(asset.creditAmount)||!zero(payable.debitAmount)||
    !new MoneyDecimal(voucher.totalAmount).eq(cents)){
    throw Error("Original pending asset and supplier credit do not reconcile to sack cost");
  }
}
