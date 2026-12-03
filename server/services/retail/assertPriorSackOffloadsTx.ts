/** Reconcile recorded partial offloads and their actual journals before another transfer. */
import {and,eq,inArray} from "drizzle-orm";
import {accountingPostingRequests,retailStockOperations,voucherEntries,vouchers} from "@shared/schema";
import type {DbTransaction} from "../../db";
import {MoneyDecimal} from "../../lib/money";
import {liveReversalOfTx} from "../accounting/voucherCorrectionHelpers";
import {retailSackRangeCost} from "./retailSackCostAllocation.mjs";
import type {OffloadSource} from "./retailSackOffloadPlan.mjs";
import {z} from "zod";

const id=z.number().int().positive();
const money=z.string().regex(/^\d{1,14}\.\d{6}$/);
const cents=z.string().regex(/^\d{1,14}\.\d{2}$/);
export const savedSackOffloadEventSchema=z.object({
 operationId:id,sackId:id,fromLocationId:id,toLocationId:id,sourceAccountId:id,destinationAccountId:id,
 movedQuantity:id,movedValue:money,bookedValue:cents,cumulativeQuantity:id,cumulativeValue:money,
 cumulativeBookedValue:cents,voucherId:id.nullable(),offloadDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
 movedRanges:z.array(z.object({sackId:id,rowNumber:id,variantId:id,barcode:z.string().min(1),locationId:id,
   offset:z.number().int().nonnegative(),quantity:id,status:z.literal("available"),value:money})).min(1),
});
export async function assertPriorSackOffloadsTx(tx:DbTransaction,companyId:number,sackId:number,sack:OffloadSource){
 const records=await tx.select({id:retailStockOperations.id,metadata:retailStockOperations.metadata})
   .from(retailStockOperations).where(and(eq(retailStockOperations.companyId,companyId),
   eq(retailStockOperations.operationType,"sack_offload"),eq(retailStockOperations.referenceId,String(sackId))))
   .orderBy(retailStockOperations.id).limit(5001);
 if(records.length>5000)throw Error("Offload history exceeds supported verification size");
 const state=sack.offloadState;
 if(!state){if(records.length)throw Error("Unexpected prior offload events");return [];}
 if(!records.length)throw Error("Prior offload events are missing");
 const allocations=new Map(sack.allocation.lines.map(l=>[l.rowNumber,l]));
 const intervals=new Map<number,Array<{start:number;end:number}>>();
 const original=new Map(sack.batches.map(r=>[r.rowNumber,r]));
 let quantity=0,exact=new MoneyDecimal(0),booked=new MoneyDecimal(0);
 const events=records.map(record=>{
   const e=savedSackOffloadEventSchema.parse(record.metadata);
   if(e.operationId!==record.id||e.sackId!==sackId||e.fromLocationId!==sack.locationId||
      e.toLocationId!==state.destinationLocationId||e.sourceAccountId!==state.sourceAccountId||e.destinationAccountId!==state.destinationAccountId)
     throw Error("Prior offload event ownership or account mapping changed");
   let q=0,v=new MoneyDecimal(0);
   for(const range of e.movedRanges){
     const line=allocations.get(range.rowNumber),source=original.get(range.rowNumber);
     if(!line||!source||range.sackId!==sackId||range.locationId!==e.toLocationId||
       range.variantId!==source.variantId||range.barcode!==source.barcode||
       !new MoneyDecimal(retailSackRangeCost(line,range.offset,range.quantity)).eq(range.value))
       throw Error("Prior offload piece allocation changed");
     const row=intervals.get(range.rowNumber)??[];
     row.push({start:range.offset,end:range.offset+range.quantity});intervals.set(range.rowNumber,row);
     q+=range.quantity;v=v.plus(range.value);
   }
   const previousRounded=exact.toDecimalPlaces(2);
   quantity+=q;exact=exact.plus(v);booked=booked.plus(e.bookedValue);
   if(q!==e.movedQuantity||!v.eq(e.movedValue)||quantity!==e.cumulativeQuantity||!exact.eq(e.cumulativeValue)||
      !exact.toDecimalPlaces(2).minus(previousRounded).eq(e.bookedValue)||!booked.eq(e.cumulativeBookedValue))
     throw Error("Prior offload cumulative value changed");
   if((e.sourceAccountId===e.destinationAccountId||new MoneyDecimal(e.bookedValue).isZero())!==(e.voucherId===null))
     throw Error("Prior offload has an unexpected journal");
   return e;
 });
 if(quantity!==state.quantity||!exact.eq(state.exactValue)||!booked.eq(state.bookedValue))
   throw Error("Prior offload events do not reconcile to sack state");
 // The union of historical moved ranges must equal the current non-receiving
 // ranges, even after subsequent sales/returns split those original ranges.
 const merge=(ranges:Array<{start:number;end:number}>)=>{
   const result:Array<{start:number;end:number}>=[];
   for(const r of ranges.sort((a,b)=>a.start-b.start)){
     const last=result.at(-1);
     if(last&&r.start<last.end)throw Error("Duplicate offloaded piece range");
     if(last&&r.start===last.end)last.end=r.end;else result.push({...r});
   }
   return result;
 };
 const current=new Map<number,Array<{start:number;end:number}>>();
 for(const r of sack.batches.filter(r=>r.status!=="receiving")){
   const row=current.get(r.rowNumber)??[];row.push({start:r.offset,end:r.offset+r.quantity});current.set(r.rowNumber,row);
 }
 for(const row of new Set([...current.keys(),...intervals.keys()])){
   if(JSON.stringify(merge(current.get(row)??[]))!==JSON.stringify(merge(intervals.get(row)??[])))
     throw Error("Prior offload history does not cover the current moved pieces");
 }
 const posted=events.filter(e=>e.voucherId!==null);
 const ids=posted.map(e=>e.voucherId!);
 if(new Set(ids).size!==ids.length)throw Error("Duplicate prior offload journal");
 // Fetch in bounded groups to stay within PostgreSQL parameter limits.
 for(let i=0;i<posted.length;i+=500){
   const group=posted.slice(i,i+500),voucherIds=group.map(e=>e.voucherId!);
   const headers=await tx.select().from(vouchers).where(and(eq(vouchers.companyId,companyId),inArray(vouchers.id,voucherIds))).orderBy(vouchers.id).for("update");
   const entries=await tx.select().from(voucherEntries).where(and(eq(voucherEntries.companyId,companyId),inArray(voucherEntries.voucherId,voucherIds))).for("update");
   const markers=await tx.select().from(accountingPostingRequests).where(and(eq(accountingPostingRequests.companyId,companyId),
     inArray(accountingPostingRequests.idempotencyKey,group.map(e=>`retail-sack-offload:${e.operationId}`))));
   const byId=new Map(headers.map(v=>[v.id,v]));
   const byKey=new Map(markers.map(m=>[m.idempotencyKey,m]));
   const sides=new Map<number,typeof entries>();
   for(const line of entries){const list=sides.get(line.voucherId)??[];list.push(line);sides.set(line.voucherId,list);}
   for(const e of group){
     const v=byId.get(e.voucherId!),m=byKey.get(`retail-sack-offload:${e.operationId}`);
     const lines=sides.get(e.voucherId!)??[],amount=new MoneyDecimal(e.bookedValue);
     const debit=lines.find(l=>l.ledgerAccountId===e.destinationAccountId),credit=lines.find(l=>l.ledgerAccountId===e.sourceAccountId);
     const value=(s:string|null)=>new MoneyDecimal(s??"0");
     if(!v||v.deletedAt||v.optional||!v.postedByEngine||v.reversalOfVoucherId||v.currency!=="USD"||
        v.sourceModule!=="Retail"||v.voucherType!=="Journal"||v.voucherNumber!==`RETAIL-SACK-OFF-${e.operationId}`||
        v.locationId!==e.toLocationId||String(v.voucherDate).slice(0,10)!==e.offloadDate||!value(v.totalAmount).eq(amount)||
        !m||m.voucherId!==v.id||m.sourceType!=="retail-sack-offload"||m.sourceId!==String(e.operationId)||
        lines.length!==2||lines.some(l=>l.supplierId!==null||l.bankAccountId!==null||l.customerId!==null||
          l.fixedAssetId!==null||l.employeeId!==null||l.factorySupplierId!==null)||
        !debit||!credit||!value(debit.debitAmount).eq(amount)||!value(debit.creditAmount).isZero()||
        !value(credit.creditAmount).eq(amount)||!value(credit.debitAmount).isZero()||
        await liveReversalOfTx(tx,companyId,v.id))throw Error("Prior offload journal is missing, reversed or inconsistent");
   }
 }
 return events;
}
