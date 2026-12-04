import {reverseExternalPendingSack} from "../server/services/retail/reverseExternalPendingSack";
import {describe,it,expect} from "vitest";
import {withFactoryWorld,type FactoryWorld} from "./helpers/rolledBackFactoryApp";
import {db} from "../server/db";
import {companyBusinessDate} from "../server/services/accounting/companyBusinessDate";
import {saveSackIntakeDraft} from "../server/services/retail/retailSackIntakeDraft";
import {changeSackContents} from "../server/services/retail/changeSackContents";
import {confirmSackIntake} from "../server/services/retail/confirmSackIntake";
import {previewSackSubmission} from "../server/services/retail/planSackSubmission";
import {submitPendingSack} from "../server/services/retail/submitPendingSack";
import {offloadSubmittedSacks,readOffloadSource} from "../server/services/retail/offloadSubmittedSack";
import {readSackLocationInventory} from "../server/services/retail/readSackLocationInventory";
import {createRetailSaleInTx} from "../server/services/retail/createRetailSaleInTx";
import {lockInventoryRowExact,setInventoryQuantity} from "../server/services/retail/retailStockLedger";
import {retailStockSubLedgerValue} from "../server/services/retail/planRetailInventoryOpeningTx";
import {retailInventoryReconciliationTx} from "../server/services/retail/retailInventoryJournal";

async function fixture(w:FactoryWorld){
 await w.q("UPDATE companies SET company_type='retail' WHERE id=$1",[w.companyId]);
 const supplierId=await w.one("INSERT INTO suppliers(company_id,code,legal_name,email) VALUES($1,$2,'Test supplier','') RETURNING id",[w.companyId,w.tag+"SUP"]);
 const mainId=await w.one("INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Main') RETURNING id",[w.companyId,w.tag+"MAIN"]);
 await w.q("INSERT INTO user_locations(user_id,company_id,location_id) VALUES($1,$2,$3),($1,$2,$4) ON CONFLICT DO NOTHING",[w.userId,w.companyId,w.locationId,mainId]);
 expect((await w.agent.post("/api/auth/set-company").send({companyId:w.companyId})).status).toBe(200);
 const actor={userId:w.userId,username:w.username};
 const date=await db.transaction(tx=>companyBusinessDate(w.companyId,tx));
 const make=async(suffix:string,cost:string,quantity:number,name="Shirt")=>{
  const draft=await saveSackIntakeDraft(w.companyId,w.userId,{sourceType:"external",idempotencyKey:w.tag+"-sack-"+suffix,
    supplierId,locationId:w.locationId,sackReference:w.tag+"-B-"+suffix,invoiceReference:w.tag+"-INV-"+suffix,
    invoiceDate:date,currency:"USD",totalCost:cost,exchangeRate:"1"});
  await changeSackContents(w.companyId,draft.operationId,w.userId,{kind:"append",source:"manual",expectedVersion:0,
    requestId:w.tag+"-items-"+suffix,lines:[{name,quantity,category:"Clothing",brand:"Other / No Brand",size:"One Size",
      color:"Default",sellingPrice:5,sku:"",barcode:"",imageUrls:[]}]});
  await confirmSackIntake(w.companyId,draft.operationId,actor,{expectedVersion:1,confirmNewPayable:true});
  const review=await previewSackSubmission(w.companyId,draft.operationId);
  const saved=await submitPendingSack(w.companyId,draft.operationId,review.version,actor,review.fingerprint);
  return {id:draft.operationId,...readOffloadSource(draft.operationId,saved)};
 };
 const offload=(sacks:Array<{id:number;version:number}>)=>offloadSubmittedSacks(w.companyId,{companyId:w.companyId,
   idempotencyKey:w.tag+"-offload-"+sacks.map(s=>s.id).join("-"),toLocationId:mainId,
   sacks:sacks.map(s=>({sackId:s.id,expectedVersion:s.version,mode:"all"}))},actor);
 const saleBody=(key:string,variantId:number,quantity:number,locationId=mainId)=>({
  idempotencyKey:w.tag+"-"+key,locationId,items:[{variantId,quantity}],payments:[{method:"cash",amount:quantity*5}],
 });
 const sell=(key:string,variantId:number,quantity:number,locationId=mainId)=>w.agent.post("/api/pos/retail/sales").send(saleBody(key,variantId,quantity,locationId));
 const refund=(saleId:number,saleItemId:number,quantity:number,restock:boolean,key:string)=>w.agent.post(`/api/pos/retail/sales/${saleId}/returns`).send({
  locationId:mainId,idempotencyKey:w.tag+"-"+key,items:[{saleItemId,quantity,restock}],refundDestination:"original"});
 const balance=async(code:string)=>Number((await w.q("SELECT COALESCE(sum(e.debit_amount-e.credit_amount),0)::text AS total FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id JOIN ledger_accounts a ON a.id=e.ledger_account_id WHERE v.company_id=$1 AND a.code=$2 AND v.deleted_at IS NULL AND NOT v.optional",[w.companyId,code]))[0].total);
 const supplierBalance=async()=>Number((await w.q("SELECT COALESCE(sum(e.credit_amount-e.debit_amount),0)::text AS total FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id WHERE v.company_id=$1 AND e.supplier_id=$2 AND v.deleted_at IS NULL AND NOT v.optional",[w.companyId,supplierId]))[0].total);
 const inventory=(sackId:number)=>readSackLocationInventory(w.companyId,{sackId:String(sackId),status:"all"});
 return {make,offload,sell,refund,balance,supplierBalance,inventory,mainId,actor};
}
describe("Phase 7 tracked Retail POS lifecycle",()=>{
 it("blocks receiving-only sales, sells 120 at original cost, restores returns and cancellation without changing supplier",()=>withFactoryWorld(async w=>{
  const f=await fixture(w),s=await f.make("A","200",200),variant=s.batches[0].variantId,barcode=s.batches[0].barcode;
  const scan=await w.agent.get(`/api/pos/retail/barcodes/${encodeURIComponent(barcode)}?locationId=${w.locationId}`);
  expect(scan.status).toBe(200);expect(scan.body.quantity).toBe(0);
  const list=await w.agent.get(`/api/pos/retail/items?locationId=${w.locationId}&inStockOnly=true`);
  expect(list.status).toBe(200);expect(list.body.some((r:{variantId:number})=>r.variantId===variant)).toBe(false);
  await expect(db.transaction(tx=>createRetailSaleInTx(tx,{companyId:w.companyId,locationId:w.locationId,
   idempotencyKey:w.tag+"-blocked",items:[{variantId:variant,quantity:1}],userId:w.userId,canSellNegativeStock:true}))).rejects.toThrow(/receiving/);
  await expect(db.transaction(async tx=>{await lockInventoryRowExact(tx,w.companyId,variant,w.locationId);
   await setInventoryQuantity(tx,w.companyId,variant,w.locationId,199);})).rejects.toThrow(/tracked sack/);
  await f.offload([s]);
  const sold=await f.sell("sale",variant,120);
  expect(sold.status).toBe(201);const sale=sold.body.sale,item=sale.items[0];
  expect(item.sackOrigin).toEqual({sacks:[{sackId:s.id,sackReference:s.sackReference,quantity:120}],legacyQuantity:0});
  expect(item).not.toHaveProperty("unitCost");
  expect((await f.inventory(s.id)).summary).toMatchObject({soldQuantity:120,remainingQuantity:80,remainingValue:"80.000000"});
  expect(await f.balance("RETAIL-COGS")).toBe(120);expect(await f.balance("RETAIL-INVENTORY")).toBe(80);
  expect(await f.balance("RETAIL-SALES")).toBe(-600);
  const replay=await f.sell("sale",variant,120);expect(replay.status).toBe(200);expect(replay.body.sale.id).toBe(sale.id);
  expect(await f.balance("RETAIL-COGS")).toBe(120);
  const returned=await f.refund(sale.id,item.id,1,true,"return");
  expect(returned.status).toBe(201);expect(returned.body.costValue).toBe(1);
  expect((await f.inventory(s.id)).summary).toMatchObject({soldQuantity:119,availableQuantity:81});
  const damaged=await f.refund(sale.id,item.id,1,false,"damaged");
  expect(damaged.status).toBe(201);expect(damaged.body.costValue).toBe(0);
  expect((await f.inventory(s.id)).summary).toMatchObject({soldQuantity:118,discardedQuantity:1,availableQuantity:81});
  const cancel=await w.agent.post(`/api/pos/retail/sales/${sale.id}/cancel`).send({locationId:f.mainId,idempotencyKey:w.tag+"-cancel",reason:"Test cancellation"});
  expect(cancel.status).toBe(201);
  expect((await f.inventory(s.id)).summary).toMatchObject({soldQuantity:0,discardedQuantity:1,availableQuantity:199,remainingValue:"199.000000"});
  expect(await f.balance("RETAIL-COGS")).toBe(1);expect(await f.balance("RETAIL-INVENTORY")).toBe(199);
  expect(await f.supplierBalance()).toBe(200);
 }));
 it("requires the original sold piece back before supplier cancellation, then reverses receipt without a second refund",()=>withFactoryWorld(async w=>{
  const f=await fixture(w),s=await f.make("A","1",3);await f.offload([s]);
  const response=await f.sell("supplier-return",s.batches[0].variantId,1);
  expect(response.status).toBe(201);const sale=response.body.sale,item=sale.items[0];
  const reverse=async()=>{
    const [row]=await w.q("SELECT metadata->>'version' version FROM retail_stock_operations WHERE company_id=$1 AND id=$2",[w.companyId,s.id]);
    return reverseExternalPendingSack(w.companyId,s.id,{expectedVersion:Number(row.version),reason:"Supplier accepted the returned shipment",confirmStockRemoval:true,confirmSupplierCredit:true},{userId:w.userId});
  };
  await expect(reverse()).rejects.toThrow(/Return and restock the original POS sale item/);
  expect(await f.supplierBalance()).toBe(1);expect(await f.balance("RETAIL-COGS")).toBe(0.33);
  expect((await f.refund(sale.id,item.id,1,true,"supplier-return-refund")).status).toBe(201);
  expect(await reverse()).toMatchObject({status:"reversed",reversedStockQuantity:3});
  expect(await f.balance("RETAIL-COGS")).toBe(0);expect(await f.balance("RETAIL-INVENTORY")).toBe(0);expect(await f.supplierBalance()).toBe(0);
 }));
 it("identical variant in two sacks: FIFO original COGS and exact cross-sack return",()=>withFactoryWorld(async w=>{
  const f=await fixture(w),a=await f.make("A","100",100),b=await f.make("B","200",100);
  expect(a.batches[0].variantId).toBe(b.batches[0].variantId);await f.offload([a,b]);
  const sold=await f.sell("fifo",a.batches[0].variantId,120);
  expect(sold.status).toBe(201);const sale=sold.body.sale,item=sale.items[0];
  expect(item.sackOrigin.sacks.map((s:{sackId:number;quantity:number})=>[s.sackId,s.quantity])).toEqual([[a.id,100],[b.id,20]]);
  expect(await f.balance("RETAIL-COGS")).toBe(140);
  const returned=await f.refund(sale.id,item.id,101,true,"cross-return");
  expect(returned.status).toBe(201);expect(returned.body.costValue).toBe(102);
  expect((await f.inventory(a.id)).summary).toMatchObject({availableQuantity:100,soldQuantity:0});
  expect((await f.inventory(b.id)).summary).toMatchObject({availableQuantity:81,soldQuantity:19});
  expect(await f.balance("RETAIL-COGS")).toBe(38);expect(await f.balance("RETAIL-INVENTORY")).toBe(262);
  expect(await f.supplierBalance()).toBe(300);
 }));
 it("three $1/3 pieces post exactly $1 of COGS and reverse the original 34 cents",()=>withFactoryWorld(async w=>{
  const f=await fixture(w),a=await f.make("A","1",3,"Small item");await f.offload([a]);
  const sales=[];
  for(let i=0;i<3;i++){
    const r=await f.sell("cent-"+i,a.batches[0].variantId,1);expect(r.status).toBe(201);sales.push(r.body.sale);
  }
  expect(await f.balance("RETAIL-COGS")).toBe(1);expect(await f.balance("RETAIL-INVENTORY")).toBe(0);
  const back=await f.refund(sales[1].id,sales[1].items[0].id,1,true,"cent-return");
  expect(back.status).toBe(201);expect(back.body.costValue).toBe(0.34);
  expect(await f.balance("RETAIL-COGS")).toBe(0.66);expect(await f.balance("RETAIL-INVENTORY")).toBe(0.34);
  expect((await f.inventory(a.id)).summary).toMatchObject({availableQuantity:1,remainingValue:"0.333333"});
  const stock=await retailStockSubLedgerValue(db,w.companyId);
  expect(stock.value.toFixed(2)).toBe("0.34");
  expect(stock.sackValuation).toMatchObject({trackedBookedValue:"0.34",trackedExactValue:"0.333333000000"});
  const reconciliation=await retailInventoryReconciliationTx(db,w.companyId);
  expect(reconciliation).toMatchObject({ledger:"0.34",subLedger:"0.34",difference:"0.00",pendingSackControl:{expected:"0.00",ledger:"0.00",reconciled:true}});
  expect(await f.supplierBalance()).toBe(1);
 }));
});
