import {and,eq,sql,isNull} from "drizzle-orm";
import {containerOffloads,containerOffloadItems,containers,inventory,ledgerAccounts,voucherEntries,vouchers,locations} from "@shared/schema";
import {db,type DbTransaction,type DatabaseOrTransaction} from "../../db";
import {allocateCents,toMoney,sumMoney,MoneyDecimal} from "../../lib/money";
import {setInventoryValuationTx} from "../inventory/inventory-balance-writes/inventoryBalanceWrites";
import {postErpVoucherTx,type ErpVoucherLine} from "../accounting/erp-voucher-posting/erpVoucherPosting";
import {isPerpetualInventoryActive} from "../accounting/perpetualInventory/cutover";
import {systemAccountIdsTx} from "../accounting/perpetualInventory/linkedJournal";
import {getOrCreateInventoryControlAccount} from "../accounting/inventoryControlAccount";
import {parseContainerChargeVoucherNumber} from "./offload-lifecycle/charge-voucher-sync";
import {beginSourceCorrection,readSourceRevisions,checkSourceRevision,recordSourceRevision,MANAGEMENT_SOURCE_MODULE,sourceRefuse,type SourceActor} from "../accounting/managementSourceRevisions";
import {companyClosedThroughTx} from "../accounting/voucherCorrection";
import {dateOnly} from "../accounting/voucherCorrectionHelpers";
import {readLinkedChargeSource,readLinkedChargeOptions} from "./closedLinkedChargeSource";

type Allocation={stockItemId:number;locationId:number;quantity:string};
type Payload={offloadId:number;containerId:number;prefix:string;before:string;after:string;delta:string;stockDelta:string;soldDelta:string;expenseAccountId:number;allocations:(Allocation&{valueDelta:string})[];periodic:boolean};
function exact(raw:unknown,dp:number){if(typeof raw!=="string"||!/^\d+(\.\d+)?$/.test(raw)||raw.length>20)sourceRefuse("Enter a non-negative exact amount.");const d=new MoneyDecimal(raw as string);if(!d.eq(d.toDecimalPlaces(dp)))sourceRefuse("Invalid amount precision.");return d;}
export async function readOffloadCostCorrections(executor:DatabaseOrTransaction,companyId:number,offloadId:number){
 const r=await executor.execute(sql`SELECT source_id AS "sourceId",revision,correction_voucher_id AS "voucherId",posting_date::text AS date,payload,reason
 FROM erp_management_source_revisions WHERE company_id=${companyId} AND source_kind='container-charge' AND payload->>'offloadId'=${String(offloadId)} ORDER BY source_id,revision`);
 return r.rows as unknown as {sourceId:number;revision:number;voucherId:number;date:string;payload:Payload;reason:string}[];
}
export async function readOffloadCostCorrectionOptions(companyId:number,offloadId:number){
 if(offloadId<0)return readLinkedChargeOptions(companyId,-offloadId,await readOffloadCostCorrections(db,companyId,offloadId));
 const r=await db.execute(sql`SELECT c.id AS "containerId",c.container_number AS "containerNumber",COALESCE(c.offload_date,o.offloaded_at::date)::text AS date,o.optional
 FROM container_offloads o JOIN containers c ON c.id=o.container_id WHERE c.company_id=${companyId} AND o.id=${offloadId} AND c.deleted_at IS NULL AND c.status='OFFLOADED'`);
 const offload=r.rows[0] as {containerId:number;containerNumber:string;date:string;optional:boolean}|undefined;
 const through=await companyClosedThroughTx(db,companyId);
 if(!offload||offload.optional||!through||offload.date>through)return null;
 const [details,history,chargeRows]=await Promise.all([
 db.execute(sql`SELECT oi.stock_item_id AS "stockItemId",si.code,si.name,oi.quantity::text AS "received",l.id AS "locationId",l.name AS "locationName",i.quantity::text AS "available"
 FROM container_offload_items oi JOIN stock_items si ON si.id=oi.stock_item_id AND si.company_id=${companyId}
 LEFT JOIN inventory i ON i.stock_item_id=si.id AND i.company_id=si.company_id AND i.quantity>0
 LEFT JOIN locations l ON l.id=i.location_id AND l.company_id=${companyId} AND l.deleted_at IS NULL
 WHERE oi.offload_id=${offloadId} ORDER BY si.code,l.id`),
 readOffloadCostCorrections(db,companyId,offloadId),
 db.execute(sql`SELECT id,voucher_number AS number,total_amount::text AS amount FROM vouchers WHERE company_id=${companyId} AND deleted_at IS NULL AND NOT optional AND currency='USD'
 AND voucher_type IN ('Payment','Journal') AND COALESCE(effective_date,voucher_date)<=${through}::date AND voucher_number ~ '^(DUTY|OFFICE|TRANS|XFER|CHG)-' ORDER BY id`)
 ]);
 const charges=chargeRows.rows.filter(v=>parseContainerChargeVoucherNumber(String(v.number))?.containerNumber===offload.containerNumber).map(v=>{const last=history.filter(h=>h.sourceId===v.id).at(-1);return {...v,amount:last?.payload.after??v.amount,revision:last?.revision??0};});
 return {charges,stock:details.rows,history};
}

/** Historical cost correction with explicitly reviewed remaining quantities.
 * All received/sold/transfer evidence stays dated as originally posted. */
export async function correctClosedOffloadCostTx(tx:DbTransaction,p:{companyId:number;offloadId:number;voucherId:number;newAmount:string;allocations:Allocation[];expectedRevision:number;reason:string;actor:SourceActor}){
 const {companyId,offloadId,voucherId,actor,reason,expectedRevision}=p;
 const {through,date}=await beginSourceCorrection(tx,companyId,"container-charge",voucherId,actor,reason,expectedRevision);
 // A negative offload ID denotes an immutable destination receipt, never a source PO.
 const linked=offloadId<0?await readLinkedChargeSource(tx,companyId,-offloadId,voucherId,through,true):null;
 let container:{id:number;containerNumber:string},totalBales:string|number|null;
 let items:{stockItemId:number;quantity:string;valueMoved:string|null}[];
 if(linked){
  container={id:linked.containerId,containerNumber:linked.containerNumber};
  items=linked.items;totalBales=sumMoney(items.map(i=>i.quantity)).toFixed(3);
  if(await isPerpetualInventoryActive(tx,companyId,date))sourceRefuse("Receipt accounting basis changed; a reviewed perpetual correction is required.");
 }else{
 const [offload]=await tx.select().from(containerOffloads).where(eq(containerOffloads.id,offloadId)).for("update");
 if(!offload||offload.optional)sourceRefuse("An active owned offload is required.");
 const [ownedContainer]=await tx.select().from(containers).where(and(eq(containers.id,offload.containerId),eq(containers.companyId,companyId))).for("update");
 const deleted=ownedContainer?(await tx.execute(sql`SELECT deleted_at IS NOT NULL AS deleted FROM containers WHERE id=${ownedContainer.id}`)).rows[0]?.deleted===true:true;
 if(!ownedContainer||deleted||ownedContainer.status!=="OFFLOADED"||!ownedContainer.offloadDate||ownedContainer.offloadDate>through)sourceRefuse("Choose an offload in the closed period.");
 const blocked=await tx.execute(sql`SELECT (SELECT count(*) FROM container_offloads WHERE container_id=${ownedContainer.id})<>1 OR EXISTS(SELECT 1 FROM erp_supplier_return_lines WHERE offload_id=${offloadId})
 OR EXISTS(SELECT 1 FROM intercompany_trades WHERE physical_container_id=${ownedContainer.id} AND (source_company_id=${companyId} OR destination_company_id=${companyId})) AS blocked`);
 if(blocked.rows[0]?.blocked)sourceRefuse("Multiple offloads, linked-company receipts or supplier returns require their own reviewed cost allocation.");

  container=ownedContainer;totalBales=offload.totalBales;
  items=await tx.select().from(containerOffloadItems).where(eq(containerOffloadItems.offloadId,offloadId)).orderBy(containerOffloadItems.stockItemId).for("update");
 }
 const [original]=await tx.select().from(vouchers).where(and(eq(vouchers.id,voucherId),eq(vouchers.companyId,companyId))).for("update");
 const parsed=linked?{prefix:linked.prefix,containerNumber:linked.containerNumber}:parseContainerChargeVoucherNumber(original?.voucherNumber);
 if(!original||original.deletedAt||original.optional||original.currency!=="USD"||!parsed||parsed.containerNumber!==container.containerNumber||
  !dateOnly(original.effectiveDate??original.voucherDate)||dateOnly(original.effectiveDate??original.voucherDate)!>through||!["Payment","Journal"].includes(original.voucherType)||original.reversalOfVoucherId!=null)sourceRefuse("An exact original USD landing charge voucher is required.");
 if(linked&&(original.sourceModule!=="INTERCOMPANY_CONTAINER"||original.voucherType!=="Payment"||!toMoney(original.totalAmount).eq(linked.amount)))sourceRefuse("Mapped receipt charge payment does not match the original posted amount.");
 const reverse=await tx.execute(sql`SELECT 1 FROM vouchers WHERE company_id=${companyId} AND reversal_of_voucher_id=${voucherId} AND deleted_at IS NULL LIMIT 1`);
 if(reverse.rows.length)sourceRefuse("Original charge has been reversed.");
 const entries=await tx.select().from(voucherEntries).where(and(eq(voucherEntries.companyId,companyId),eq(voucherEntries.voucherId,voucherId)));
 const debit=entries.filter(e=>toMoney(e.baseDebitAmount??e.debitAmount).gt(0)),credit=entries.filter(e=>toMoney(e.baseCreditAmount??e.creditAmount).gt(0));
 if(entries.length!==2||debit.length!==1||credit.length!==1||!debit[0].ledgerAccountId||!credit[0].ledgerAccountId||debit[0].ledgerAccountId===credit[0].ledgerAccountId||
 entries.some(e=>e.bankAccountId||e.customerId||e.supplierId||e.employeeId||e.factorySupplierId||e.fixedAssetId||(e.transactionCurrency??"USD")!=="USD")||
 !toMoney(debit[0].baseDebitAmount??debit[0].debitAmount).eq(original.totalAmount??0)||!toMoney(credit[0].baseCreditAmount??credit[0].creditAmount).eq(original.totalAmount??0))
 sourceRefuse("The original landing charge does not have a verified single expense and funding pair.");
 const expense=debit[0].ledgerAccountId!,funding=credit[0].ledgerAccountId!;
 const accounts=await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.companyId,companyId));
 if(!accounts.some(a=>a.id===expense&&!a.deletedAt&&/expense|purchases/i.test(a.accountType+" "+a.code))||!accounts.some(a=>a.id===funding&&!a.deletedAt))sourceRefuse("Original charge accounts cannot be verified.");
 if(linked&&!accounts.some(a=>a.id===expense&&a.code===linked.expenseCode))sourceRefuse("Original linked expense account does not match the mapped charge kind.");
 const prior=await readSourceRevisions<Payload>(tx,companyId,"container-charge",voucherId);
 checkSourceRevision(prior,expectedRevision);
 if(prior.some(r=>r.payload.offloadId!==offloadId))sourceRefuse("Charge correction belongs to a different receipt.");
 const before=toMoney(prior.at(-1)?.payload.after??original.totalAmount),after=exact(p.newAmount,2),delta=after.minus(before);
 if(delta.isZero())return {changed:false,revision:expectedRevision,delta:"0.00"};
 if(!items.length||items.some(i=>!toMoney(i.quantity).gt(0)||i.valueMoved==null)||new Set(items.map(i=>i.stockItemId)).size!==items.length||
  !sumMoney(items.map(i=>i.quantity)).eq(totalBales??0))sourceRefuse("Original offload quantities and exact cost evidence are incomplete.");
 const itemIds=new Set(items.map(i=>i.stockItemId));
 const requested=new Map<string,Allocation>();
 for(const a of p.allocations){
  if(!itemIds.has(a.stockItemId)||!Number.isSafeInteger(a.locationId)||a.locationId<=0)sourceRefuse("Invalid stock allocation.");
  const key=a.stockItemId+":"+a.locationId;if(requested.has(key))sourceRefuse("Duplicate stock allocation.");
  exact(a.quantity,3);requested.set(key,a);
 }
 const shares=allocateCents(items.map(i=>i.quantity),delta),allocationEvidence:Payload["allocations"]=[];
 const balances=await tx.select().from(inventory).where(and(eq(inventory.companyId,companyId),sql`${inventory.stockItemId} IN (${sql.join(items.map(i=>sql`${i.stockItemId}`),sql`, `)})`)).orderBy(inventory.stockItemId,inventory.locationId).for("update");
 const owned=await tx.select({id:locations.id}).from(locations).where(and(eq(locations.companyId,companyId),isNull(locations.deletedAt)));
 const ownedIds=new Set(owned.map(l=>l.id));
 const mirrored=await tx.execute(sql`SELECT 1 FROM stock_items si JOIN factory_bale_products f ON f.company_id=si.company_id AND si.code IN(f.code,f.article_code)
 WHERE si.company_id=${companyId} AND UPPER(si.uom)='BALE' AND si.id IN (${sql.join(items.map(i=>sql`${i.stockItemId}`),sql`, `)}) LIMIT 1`);
 if(mirrored.rows.length)sourceRefuse("Factory mirror stock is not eligible for an ERP cost correction.");
 let stockDelta=toMoney(0);
 for(let k=0;k<items.length;k++){
  const item=items[k],alloc=[...requested.values()].filter(a=>a.stockItemId===item.stockItemId).sort((a,b)=>a.locationId-b.locationId);
  const qtys=alloc.map(a=>exact(a.quantity,3)),totalQty=sumMoney(qtys),received=toMoney(item.quantity);
  if(totalQty.gt(received))sourceRefuse("Reviewed stock allocation exceeds the original received quantity.");
  const pieces=allocateCents([...qtys,received.minus(totalQty)],shares[k]);
  for(let j=0;j<alloc.length;j++){
   const a=alloc[j],q=qtys[j],value=pieces[j];
   if(q.isZero())continue;
   const row=balances.find(i=>i.stockItemId===item.stockItemId&&i.locationId===a.locationId);
   if(!ownedIds.has(a.locationId)||!row||toMoney(row.quantity).lt(q)||toMoney(row.totalValue).lt(0))sourceRefuse("Reviewed remaining stock no longer matches live inventory.");
   const next=toMoney(row.totalValue).plus(value);if(next.lt(0))sourceRefuse("Correction would make inventory value negative.");
   if(!value.isZero()){
    await setInventoryValuationTx(tx,{companyId,locationId:a.locationId,stockItemId:a.stockItemId,before:row,totalValue:next.toFixed(2),averageRate:next.div(row.quantity).toFixed(7)});
    await tx.execute(sql`INSERT INTO inventory_value_movements(company_id,source_number,source_type,source_id,movement_date,stock_item_id,location_id,quantity_delta,value_delta)
    VALUES(${companyId},${"MG-COST-"+voucherId+"-"+(expectedRevision+1)},'management-container-cost',${voucherId+":"+(expectedRevision+1)},${date}::date,${a.stockItemId},${a.locationId},0,${value.toFixed(2)})`);
   }
   stockDelta=stockDelta.plus(value);allocationEvidence.push({...a,valueDelta:value.toFixed(2)});
  }
 }
 const sold=delta.minus(stockDelta),perpetual=await isPerpetualInventoryActive(tx,companyId,date);
 const signed=(id:number,amount:ReturnType<typeof toMoney>):ErpVoucherLine=>({ledgerAccountId:id,debit:amount.gt(0)?amount.toFixed(2):"0",credit:amount.lt(0)?amount.abs().toFixed(2):"0",narration:"Landed cost correction for "+container.containerNumber});
 const lines:ErpVoucherLine[]=[signed(funding,delta.negated())];
 if(perpetual){
  const inventoryId=(await getOrCreateInventoryControlAccount(tx,companyId)).id,cogsId=(await systemAccountIdsTx(tx,companyId,["COGS"])).get("COGS")!;
  if(!stockDelta.isZero())lines.push(signed(inventoryId,stockDelta));if(!sold.isZero())lines.push(signed(cogsId,sold));
 }else lines.push(signed(expense,delta));
 const revision=expectedRevision+1;
 const posted=await postErpVoucherTx(tx,{companyId,voucherType:"Journal",voucherDate:date,effectiveDate:date,currency:"USD",sourceModule:MANAGEMENT_SOURCE_MODULE,description:"Landed cost correction — "+container.containerNumber,lines,source:{type:"management-container-cost",id:companyId+":"+voucherId,revision},actor:{...actor,reason}});
 if(posted.replayed)sourceRefuse("Cost correction already posted; reload.");
 const payload:Payload={offloadId,containerId:container.id,prefix:parsed.prefix,before:before.toFixed(2),after:after.toFixed(2),delta:delta.toFixed(2),stockDelta:stockDelta.toFixed(2),soldDelta:sold.toFixed(2),expenseAccountId:expense,allocations:allocationEvidence,periodic:!perpetual};
 await recordSourceRevision(tx,{companyId,kind:"container-charge",id:voucherId,revision,originalVoucherId:voucherId,voucherId:posted.voucher.id,date,payload,actor,reason});
 return {changed:true,revision,voucherId:posted.voucher.id,date,...payload};
}
