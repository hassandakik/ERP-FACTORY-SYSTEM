import { sql } from "drizzle-orm";
import { MoneyDecimal } from "../../lib/money";
import type { CompanyScopedTransaction } from "../security/transactionCompanyScope";
import { postStockMovementTx } from "../inventory/stockMovementIntegrityService";
import type { applyInitialLinkedReceiptCorrectionTx } from "./applyInitialLinkedReceiptCorrectionTx";
import { loadLinkedReceiptSuspensionTx } from "./loadLinkedReceiptSuspensionTx";
import { loadLinkedReceiptCorrectionJournalsTx } from "./loadLinkedReceiptCorrectionJournalsTx";

type Dependencies = Parameters<typeof applyInitialLinkedReceiptCorrectionTx>[2];
type RestoreInput = {companyId:number;receiptId:number;expectedVersion:number;expectedPostingDate?:string;postingDate:string;actor:{userId:string;reason:string}};

function validateRestoreRequest(input: RestoreInput) {
  const day=input.postingDate;
  const parsed=new Date(day+"T00:00:00Z");
  if(input.expectedVersion!==2||!/^\d{4}-\d{2}-\d{2}$/.test(day)||day.startsWith("0000")||
    !Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==day||
    !input.actor.userId?.trim()||input.actor.reason.trim().length<3||input.actor.reason.length>1000) {
    throw new Error("Invalid linked receipt restoration");
  }
  return day;
}

function verifyRestoredStock(
  actual: Awaited<ReturnType<Dependencies["receive"]>>["exactReceiptImage"],
  item: Awaited<ReturnType<typeof loadLinkedReceiptSuspensionTx>>["items"][number]
) {
  if(!actual || actual.existedBefore!==item.existedBefore ||
    actual.before.quantity!==item.before.quantity || actual.before.totalValue!==item.before.totalValue ||
    actual.before.costMemory!==item.before.costMemory || actual.after.quantity!==item.after.quantity ||
    actual.after.totalValue!==item.after.totalValue || actual.after.costMemory!==item.after.costMemory) {
    throw new Error("Restored stock does not match the verified suspended receipt");
  }
}

/** Restore from a fully verified suspension, inside the same destination
 * transaction as the inventory, ledger and immutable state writes. */
export async function restoreLinkedReceiptTx(
  tx:CompanyScopedTransaction,
  input: RestoreInput,
  dependencies:Dependencies,
) {
  const day = validateRestoreRequest(input);
  const suspension=await loadLinkedReceiptSuspensionTx(tx,input);
  if(input.expectedPostingDate!==undefined&&input.expectedPostingDate!==suspension.originalPostingDate) {
    throw new Error("Refresh the suspended offload before restoring it");
  }
  if(day<suspension.correctionDate) throw new Error("Restore date cannot be before the suspension");
  await tx.execute(sql`SELECT public.erp_assert_accounting_date_open(${input.companyId},${day}::date)`);
  const {receipt,documents}=await loadLinkedReceiptCorrectionJournalsTx(tx,input,suspension);
  if(receipt.tradeId!==suspension.tradeId||receipt.date!==suspension.originalPostingDate) {
    throw new Error("Restoration journals do not match the suspended trade");
  }
  const journals:{originalVoucherId:number;restoredVoucherId:number}[]=[];
  const used=new Set(suspension.journals.flatMap(j=>[j.originalVoucherId,j.compensationVoucherId]));
  for(const doc of documents){
    const result=await dependencies.journals({
      companyId:input.companyId,voucherDate:day,voucherType:"Journal",currency:"USD",sourceModule:"INTERCOMPANY_CONTAINER",
      description:`Restore linked receipt ${input.receiptId}, voucher ${doc.id}`,
      source:{type:"ic-linked-receipt-restore",id:doc.id,revision:`${input.receiptId}:3`},actor:input.actor,
      lines:doc.lines.map(line=>({ledgerAccountId:line.ledgerAccountId,debit:line.debit,credit:line.credit,narration:line.narration})),
    });
    const id=result.voucher.id;
    if(result.replayed||!Number.isSafeInteger(id)||id<1||used.has(id)) throw new Error("Restore did not create a new verified journal");
    used.add(id);
    journals.push({originalVoucherId:doc.id,restoredVoucherId:id});
  }

  const stock:{itemId:number;movementId:number;quantity:string;value:string}[]=[];
  for(const item of suspension.items){
    const restored=await dependencies.receive({companyId:input.companyId,locationId:suspension.locationId,
      stockItemId:item.stockItemId,quantity:item.receivedQuantity,value:item.receivedValue});
    verifyRestoredStock(restored.exactReceiptImage, item);
    const posting=await postStockMovementTx(tx,{
      companyId:input.companyId,stockItemId:item.stockItemId,kind:"receipt",quantity:item.receivedQuantity,
      unitCost:item.unitCost,toLocationId:suspension.locationId,occurredAt:day+"T12:00:00Z",
      source:{sourceType:"intercompany-linked-receipt-restore",sourceId:String(input.receiptId),
        idempotencyKey:`ic-receipt-restore:${input.receiptId}:3:${item.stockItemId}`},
      actor:input.actor,allowNegativeStock:false,
    },dependencies.stock);
    if(posting.idempotent||posting.movements.length!==1||
      !new MoneyDecimal(posting.value).toDecimalPlaces(2).eq(item.receivedValue)) {
      throw new Error("Restoration stock movement does not match the approved amount");
    }
    stock.push({itemId:item.stockItemId,movementId:posting.movements[0].id,quantity:item.receivedQuantity,value:item.receivedValue});
  }
  const transition={
    action:"restore",state:"active",version:3,receiptId:input.receiptId,tradeId:suspension.tradeId,
    destinationCompanyId:input.companyId,originalPostingDate:suspension.originalPostingDate,
    postingDate:day,reason:input.actor.reason,stock,journals,
  };
  const written=await tx.execute(sql`
    INSERT INTO public.intercompany_audit_events
      (event_key,relationship_id,source_company_id,actor_user_id,event_type,source_reference,payload)
    VALUES (${`ic-linked-receipt-lifecycle:${input.receiptId}:3`},${suspension.relationshipId},
      ${suspension.sourceCompanyId},${input.actor.userId},'intercompany-linked-receipt-lifecycle',
      ${String(suspension.containerId)},${JSON.stringify(transition)}::jsonb) RETURNING id
  `);
  if(!(written&&typeof written==="object"&&"rows" in written&&Array.isArray(written.rows)&&written.rows.length===1)){
    throw new Error("Restored receipt lifecycle could not be recorded");
  }
  return transition;
}
