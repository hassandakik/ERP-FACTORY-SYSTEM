import { and,eq,inArray,isNull } from "drizzle-orm";
import { containerSales,vouchers,voucherEntries } from "@shared/schema";
import { HttpError } from "../../lib/httpHandlers";
import { usdLineAmounts } from "../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { editPostedFactoryVoucherTx } from "../../services/factory/factoryVoucherCorrection";
import { insertVoucherEntriesTx,updateVoucherEntryTx,deleteVoucherEntriesTx } from "../../services/accounting/voucher-entry-writes/voucherEntryWrites";
import type { Request } from "express";

// Only the delta above or below the locked handover is an open party balance.
export function allocation(cents: number) {
  if (!Number.isSafeInteger(cents) || cents <= 0) throw new Error("Invalid container total");
  const delta = cents - 2128600;
  const total = (cents/100).toFixed(2);
  const difference = (Math.abs(delta)/100).toFixed(2);
  return {total, delta, difference};
}

export async function syncAngola(tx: import("../../db").DbTransaction,req: Request,poVoucher: number,amount:string) {
  const {total,delta,difference} = allocation(Math.round(Number(amount)*100));
  const fail = () => new HttpError(409,"Linked Angola documents have changed. Reload before editing.");
  const [sale]=await tx.select().from(containerSales).where(and(eq(containerSales.companyId,13),eq(containerSales.containerId,779))).for("update");
  if (!sale?.voucherId || sale.customerId!==58 || Number(sale.commission)!==0 || Number(sale.paidAmount)>Number(total)) throw fail();
  const ids=[poVoucher,sale.voucherId];
  const docs=await tx.select().from(vouchers).where(and(eq(vouchers.companyId,13),inArray(vouchers.id,ids),isNull(vouchers.deletedAt),eq(vouchers.optional,false))).for("update");
  if(!docs.some(v=>v.id===poVoucher && v.voucherNumber==="PU-13-CAAU5989692") || !docs.some(v=>v.id===sale.voucherId && v.voucherNumber==="SA-13-CAAU5989692")) throw fail();
  await editPostedFactoryVoucherTx(tx,{companyId:13,voucherIds:ids,reason:"Linked Angola PO and sale repricing",actor:{userId:req.session.userId,username:req.session.username}},async()=>{
    for(const id of ids){
      const purchase=id===poVoucher;
      const rows=await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId,id));
      const cost=rows.find(e=>e.ledgerAccountId===4725);
      const offset=rows.find(e=>e.ledgerAccountId===4745);
      const party=rows.find(e=>purchase?e.supplierId===82:e.customerId===58);
      if(!cost || !offset || rows.length!==(party?3:2) || Number(purchase?offset.creditAmount:offset.debitAmount)!==21286) throw fail();
      await tx.update(vouchers).set({totalAmount:total}).where(eq(vouchers.id,id));
      await updateVoucherEntryTx(tx,cost.id,usdLineAmounts(purchase?total:"0.00",purchase?"0.00":total));
      if(delta===0){
        if(party) await deleteVoucherEntriesTx(tx,[party.id]);
      }else{
        const debit=purchase?delta<0:delta>0;
        const amounts=usdLineAmounts(debit?difference:"0.00",debit?"0.00":difference);
        if(party) await updateVoucherEntryTx(tx,party.id,amounts);
        else await insertVoucherEntriesTx(tx,[{companyId:13,voucherId:id,...(purchase?{supplierId:82}:{customerId:58}),...amounts,narration:"CAAU5989692 change from migrated amount"}]);
      }
    }
    await tx.update(containerSales).set({containerCost:total,totalAmount:total,updatedAt:new Date()}).where(eq(containerSales.id,sale.id));
  });
}