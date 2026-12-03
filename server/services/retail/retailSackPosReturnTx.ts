import {and,eq,sql} from "drizzle-orm";
import {retailStockMovements,retailStockOperations,retailPosSales} from "@shared/schema";
import type {DbTransaction} from "../../db";
import {MoneyDecimal,lineAmount} from "../../lib/money";
import {z} from "zod";
import {loadSackPosSourcesTx,findOriginalAllocation,bookedTrackedCostTx,persistSackPosRangesTx} from "./retailSackPosStockTx";
import {planSackPosReturn} from "./retailSackPosAllocation.mjs";
import {projectSackReceipt} from "./retailSackReceiptProjection.mjs";
import {setSackInventoryQuantity} from "./retailStockLedger";
import {lockVoucherTx,liveReversalOfTx} from "../accounting/voucherCorrectionHelpers";

const id=z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const qty=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const money=z.string().regex(/^\d{1,14}\.\d{6}$/);
const cents=z.string().regex(/^\d{1,14}\.\d{2}$/);
const rangeSchema=z.strictObject({sackId:id,sackReference:z.string().min(1),rowNumber:id,variantId:id,locationId:id,
 offset:qty,quantity:id,value:money});
export const savedSackSaleAllocationSchema=z.strictObject({
 format:z.literal(1),quantity:id,ranges:z.array(rangeSchema),legacyQuantity:qty,legacyCost:money,
 exactCost:money,bookedCost:cents,legacyBookedCost:cents,
});
export type SackSaleAllocation=z.infer<typeof savedSackSaleAllocationSchema>;

async function loadSaleAllocationTx(tx:DbTransaction,companyId:number,saleId:number,saleItemId:number,variantId:number,locationId:number,sold:string,unitCost:string){
 const [movement]=await tx.select().from(retailStockMovements).where(and(eq(retailStockMovements.companyId,companyId),
  eq(retailStockMovements.eventKey,`sale:${saleId}:${saleItemId}`),eq(retailStockMovements.referenceType,"retail_pos_sale"),
  eq(retailStockMovements.referenceId,String(saleId)),eq(retailStockMovements.movementType,"sale"),
  eq(retailStockMovements.variantId,variantId),eq(retailStockMovements.locationId,locationId))).limit(1);
 const raw=movement?.metadata.sackAllocation;
 if(raw===undefined){
   // Do not silently treat a missing tracked sale record as an old untracked sale.
   const [tracked]=await tx.select({id:retailStockOperations.id}).from(retailStockOperations).where(and(
     eq(retailStockOperations.companyId,companyId),eq(retailStockOperations.operationType,"pending_sack"),
     sql`(${retailStockOperations.metadata}->'batches') @> ${JSON.stringify([{saleItemId,status:"sold"}])}::jsonb`
   )).limit(1);
   if(tracked)throw Error("Original sack sale allocation is missing");
   return null;
 }
 const allocation=savedSackSaleAllocationSchema.parse(raw);
 if(!movement||movement.metadata.saleItemId!==saleItemId||
   !new MoneyDecimal(sold).eq(allocation.quantity)||!new MoneyDecimal(movement.quantityDelta).eq(-allocation.quantity)||
   allocation.ranges.some(r=>r.variantId!==variantId||r.locationId!==locationId)||
   !new MoneyDecimal(allocation.exactCost).div(allocation.quantity).toDecimalPlaces(6).eq(unitCost)||
   !new MoneyDecimal(allocation.legacyCost).toDecimalPlaces(2).eq(allocation.legacyBookedCost))
   throw Error("Original sale allocation does not reconcile to its sale line");
 return allocation;
}
/** Stable cents for the untracked tail of a tracked sale line. */
function legacyBookedPortion(allocation:SackSaleAllocation,alreadyReturned:number,quantity:number){
 const tracked=allocation.quantity-allocation.legacyQuantity;
 const from=Math.max(0,alreadyReturned-tracked),to=Math.max(0,alreadyReturned+quantity-tracked);
 if(to===from)return new MoneyDecimal(0);
 if(!allocation.legacyQuantity||to>allocation.legacyQuantity)throw Error("Original legacy return portion is invalid");
 const total=new MoneyDecimal(allocation.legacyBookedCost).times(100);
 return total.times(to).div(allocation.legacyQuantity).floor().minus(total.times(from).div(allocation.legacyQuantity).floor()).div(100);
}

async function verifySaleVoucherTx(tx:DbTransaction,companyId:number,saleId:number,locationId:number,booked:InstanceType<typeof MoneyDecimal>){
 const [sale]=await tx.select({voucherId:retailPosSales.accountingVoucherId}).from(retailPosSales).where(and(
  eq(retailPosSales.companyId,companyId),eq(retailPosSales.id,saleId))).limit(1);
 if(!sale?.voucherId){
   if(booked.gt(0))throw Error("Original tracked sale accounting voucher is missing");
   return;
 }
 const v=await lockVoucherTx(tx,sale.voucherId,companyId);
 if(v.deletedAt||v.optional||v.reversalOfVoucherId||!v.postedByEngine||v.locationId!==locationId||
   v.voucherNumber!==`RETAIL-SALE-${saleId}`||v.sourceModule!=="Retail"||await liveReversalOfTx(tx,companyId,v.id))
   throw Error("Original tracked sale accounting voucher is unavailable");
}

export async function returnSackPosStockTx(tx:DbTransaction,input:{
 companyId:number;saleId:number;saleItemId:number;variantId:number;locationId:number;
 sold:string;alreadyReturned:string;unitCost:string;quantity:number;restock:boolean;
 stock:{quantity:string;averageCost:string};
}){
 const {companyId,saleId,saleItemId,variantId,locationId,quantity,restock,stock}=input;
 const allocation=await loadSaleAllocationTx(tx,companyId,saleId,saleItemId,variantId,locationId,input.sold,input.unitCost);
 if(!allocation)return null; // old untracked sale retains existing refund semantics
 const alreadyReturned=Number(input.alreadyReturned);
 const sources=await loadSackPosSourcesTx(tx,companyId,{sackIds:[...new Set(allocation.ranges.map(r=>r.sackId))]});
 const plan=planSackPosReturn(allocation,alreadyReturned,quantity,r=>findOriginalAllocation(sources,r));
 const originalBooked=(await bookedTrackedCostTx(tx,companyId,locationId,sources,allocation.ranges)).plus(allocation.legacyBookedCost);
 if(!originalBooked.eq(allocation.bookedCost))throw Error("Original sale booked cost changed");
 await verifySaleVoucherTx(tx,companyId,saleId,locationId,originalBooked);
 const booked=(await bookedTrackedCostTx(tx,companyId,locationId,sources,plan.ranges)).plus(legacyBookedPortion(allocation,alreadyReturned,quantity));
 const projected=restock?projectSackReceipt(stock.quantity,stock.averageCost,quantity,plan.exactCost):null;
 if(projected){
   const delta=new MoneyDecimal(projected.valueDelta),exact=new MoneyDecimal(plan.exactCost);
   if(delta.minus(exact).abs().gte("0.005"))throw Error("Restocked sack cost cannot reconcile to aggregate inventory precision");
   await setSackInventoryQuantity(tx,companyId,variantId,locationId,projected.quantity,projected.averageCost);
 }
 await persistSackPosRangesTx(tx,companyId,sources,plan.ranges,saleItemId,restock?"restock":"discard");
 return {after:projected?.quantity??stock.quantity,unitCost:plan.unitCost,
   costValue:restock?booked:new MoneyDecimal(0),
   // The refund journal restores the original booked cents, not a newly
   // rounded weighted average. The generic tracker must not double-book it.
   projectionAdjustment:projected?booked.minus(projected.valueDelta):new MoneyDecimal(0),
   evidence:{format:1,quantity,...plan,bookedCost:booked.toFixed(2),disposition:restock?"restock":"discard"}};
}

/** A historical sale without sack provenance can be restored as untracked stock.
 * Preserve any current tracked pieces; do not create a fictitious sack. */
export async function restoreLegacyReturnAlongsideSacksTx(tx:DbTransaction,input:{
 companyId:number;variantId:number;locationId:number;quantity:number;unitCost:string;stock:{quantity:string;averageCost:string};
}){
 const sources=await loadSackPosSourcesTx(tx,input.companyId,{variantId:input.variantId,locationId:input.locationId});
 if(!sources.length)return null;
 // Existing historical fractional quantities are permitted; tracked physical
 // pieces remain untouched. Never reset the average from a negative aggregate.
 const q=new MoneyDecimal(input.stock.quantity),average=new MoneyDecimal(input.stock.averageCost);
 if(q.lt(0)||average.lt(0))throw Error("Resolve negative tracked aggregate inventory before return");
 const value=lineAmount(input.quantity,input.unitCost);
 const after=q.plus(input.quantity);
 const next=q.times(average).plus(value).div(after).toDecimalPlaces(6);
 if(after.gte("100000000000000")||next.gte("100000000000000"))throw Error("Returned inventory exceeds storage precision");
 if(after.times(next).minus(q.times(average)).minus(value).abs().gte("0.005"))throw Error("Untracked return cannot reconcile alongside sack stock");
 await setSackInventoryQuantity(tx,input.companyId,input.variantId,input.locationId,after.toFixed(6),next.toFixed(6));
 return after.toFixed(6);
}
