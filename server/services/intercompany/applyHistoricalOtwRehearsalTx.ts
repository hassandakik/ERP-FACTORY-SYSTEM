import { and,eq,inArray,sql } from "drizzle-orm";
import { containers,containerOffloads,containerSales,containerDocuments,intercompanyAuditEvents,intercompanyImportBatches,
  intercompanyImportBatchContainers,intercompanyTrades,intercompanyTradeSourcePos,intercompanyTradeLineLinks,
  intercompanyRelationshipPolicies,poLineItems,purchaseOrders,stockItems,stockItemCodeAliases } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import type { DbTransaction } from "../../db";
import { postErpVoucherTx,type ErpVoucherLine } from "../accounting/erpVoucherPosting";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { auditDigest,exactAmount } from "./cutoverAuditCore";
import { clearingPair,applySupplierTransferRehearsalTx,type CutoverActor } from "./applySupplierTransferRehearsalTx";
import { prepareSupplierTransferPlan,type CutoverBaseline } from "./supplierTransferPlan";
import { prepareHistoricalOtwPlan,type HistoricalOtwRequest } from "./prepareHistoricalOtwPlan";
import { projectHistoricalGroupBridge,assertHistoricalPairBridge } from "./historicalGroupBridge";
import { historicalOtwJournalPlan } from "./historicalOtwJournalPlan";
import { previouslyTransferredSupplierIds } from "./supplierHistoryEvidence";
import { loadTradeTx } from "./tradeSyncLoadTradeTx";
import { assertPhase5MirroredLines } from "./linkedLineGuard";
import { collectCutoverCompanyControls } from "./collectCutoverCompanyControls";
import { assertHistoricalOtwControls } from "./historicalOtwPostChecks";
import { historicalPolicySnapshot } from "./historicalLifecyclePolicy";
import { assertOriginalVoucherEvidence } from "./assertOriginalVoucherEvidence";
import { captureProtectedContainerHistory, assertProtectedContainerHistory } from "./protectedContainerHistory";

import { HISTORICAL_OTW_EVENT,historicalOtwKey } from "./historicalOtwProvenance";
export async function previouslyConvertedContainerIds(tx:DbTransaction,ids:number[]){
  if(!ids.length)return [];
  const rows=await tx.select({eventKey:intercompanyAuditEvents.eventKey}).from(intercompanyAuditEvents)
    .where(and(eq(intercompanyAuditEvents.eventType,HISTORICAL_OTW_EVENT),inArray(intercompanyAuditEvents.eventKey,ids.map(historicalOtwKey))));
  return ids.filter(id=>rows.some(row=>row.eventKey===historicalOtwKey(id)));
}

type ReadyRow=ReturnType<typeof prepareHistoricalOtwPlan>["data"]["rows"][number];

async function sourceStockIds(tx:DbTransaction,row:ReadyRow,properties:number,created:Map<string,number>){
  await assertTransactionCompanyScope(tx,properties);
  const out=new Map<number,number>();
  const norm=(v:string)=>v.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
  for(const a of row.stock){
    const key=JSON.stringify([norm(a.code),norm(a.name),norm(a.uom)]);
    let id=a.propertiesStockItemId??created.get(key)??null;
    if(id===null){
      const codeClash=await tx.select({id:stockItems.id}).from(stockItems).where(and(eq(stockItems.companyId,properties),sql`lower(trim(${stockItems.code}))=lower(trim(${a.code}))`));
      const aliasClash=await tx.select({id:stockItemCodeAliases.id}).from(stockItemCodeAliases).where(and(eq(stockItemCodeAliases.companyId,properties),sql`lower(trim(${stockItemCodeAliases.aliasCode}))=lower(trim(${a.code}))`));
      if(codeClash.length||aliasClash.length)throw new Error("Properties stock identity changed");
      const [newItem]=await tx.insert(stockItems).values({companyId:properties,code:a.code,name:a.name,uom:a.uom,
        openingQty:"0",openingRate:"0",openingValue:"0",active:true}).returning({id:stockItems.id});
      id=newItem.id;created.set(key,id);
    }
    const [item]=await tx.select().from(stockItems).where(and(eq(stockItems.id,id),eq(stockItems.companyId,properties))).for("update");
    if(!item||!item.active||item.deletedAt||norm(item.name)!==norm(a.name)||norm(item.uom)!==norm(a.uom))throw new Error("Properties stock identity changed or requires exact metadata mapping");
    out.set(a.originalPoLineId,id);
  }
  return out;
}

async function assertStillUnreceived(tx:DbTransaction,containerId:number,erp:number,originalPoId:number){
  await assertTransactionCompanyScope(tx,erp);
  const [physical]=await tx.select().from(containers).where(and(eq(containers.id,containerId),eq(containers.companyId,erp))).for("update");
  if(!physical||physical.deletedAt||physical.status!=="OTW"||physical.offloadDate)throw new Error("Original physical container changed");
  const allPo=await tx.select().from(purchaseOrders).where(eq(purchaseOrders.containerId,containerId)).for("update");
  if(allPo.length!==1||allPo[0].id!==originalPoId||allPo[0].companyId!==erp||allPo[0].status!=="Open")throw new Error("Original PO grouping changed");
  const [offload,sale,document,trade]=await Promise.all([
    tx.select({id:containerOffloads.id}).from(containerOffloads).where(eq(containerOffloads.containerId,containerId)).limit(1),
    tx.select({id:containerSales.id}).from(containerSales).where(eq(containerSales.containerId,containerId)).limit(1),
    tx.select({id:containerDocuments.id}).from(containerDocuments).where(eq(containerDocuments.containerId,containerId)).limit(1),
    tx.select({id:intercompanyTrades.id}).from(intercompanyTrades).where(eq(intercompanyTrades.physicalContainerId,containerId)).limit(1),
  ]);
  if(offload.length||sale.length||document.length||trade.length)throw new Error("Container acquired new receipt, sale, attachment or trade evidence");
  const originalLines=await tx.select().from(poLineItems).where(eq(poLineItems.poId,originalPoId)).orderBy(poLineItems.id).for("update");
  return {physical,po:allPo[0],originalLines};
}

export async function applyHistoricalOtwRehearsalTx(tx:DbTransaction,baseline:CutoverBaseline,request:HistoricalOtwRequest,
  expectedPlanDigest:string,actor:CutoverActor){
  if(process.env.NODE_ENV!=="test"||actor.role!=="Developer")throw new Error("Historical OTW conversion is restricted to disposable Developer rehearsals");
  const {erpCompanyId:erp,propertiesCompanyId:properties,asOf}=baseline.data;
  const prior=await previouslyTransferredSupplierIds(tx,baseline.data.documents.supplierMasters.filter(s=>s.companyId===erp).map(s=>s.id));
  const previousContainers=await previouslyConvertedContainerIds(tx,request.containerIds);
  const plan=prepareHistoricalOtwPlan(baseline,request,prior,previousContainers);
  if(plan.digest!==expectedPlanDigest||plan.data.groupHeldReasons.length||plan.data.readyContainerIds.length!==request.containerIds.length)throw new Error("Historical OTW plan is stale or contains held containers");
  const supplierPlan=prepareSupplierTransferPlan(baseline,request,prior);
  if(supplierPlan.digest!==plan.data.supplierPlanDigest)throw new Error("Supplier plan changed");
  const supplierIds=plan.data.supplierIdsToTransfer;
  const destinations=[...new Set(plan.data.rows.map(row=>row.destinationCompanyId))].sort((a,b)=>a-b);
  const controlledCompanies=[...new Set([erp,properties,...destinations])].sort((a,b)=>a-b);
  // Include excluded supplier partners and foreign historical posting owners.
  const protectedCompanies=[...new Set([...controlledCompanies,
    ...baseline.data.documents.physical.map(c=>c.companyId),
    ...baseline.data.documents.pos.map(p=>p.companyId),
    ...baseline.data.topology.filter(c=>c.parentCompanyId===erp).map(c=>c.id)])].sort((a,b)=>a-b);
  const protectedBefore=await captureProtectedContainerHistory(tx,protectedCompanies,request.containerIds);
  await assertOriginalVoucherEvidence(tx,baseline,controlledCompanies);
  await assertTransactionCompanyScope(tx,erp);
  // Use the SAME original baseline and transaction for supplier balances and
  // PO conversion. A failure anywhere rolls back BOTH, never half a cutover.
  const supplierResults=await applySupplierTransferRehearsalTx(tx,baseline,request,supplierPlan.digest,supplierIds,actor);
  const supplierMap=new Map(supplierResults.results.map(row=>[row.sourceSupplierId,row]));
  const clearingPairs=new Map<number,Awaited<ReturnType<typeof clearingPair>>>();
  const pairCompanies=[...new Set([...destinations,...(supplierResults.results.some(r=>!exactAmount(r.signedBalance).isZero())?[erp]:[])])];
  for(const destination of pairCompanies)clearingPairs.set(destination,await clearingPair(tx,destination,properties));
  const projection=projectHistoricalGroupBridge(erp,supplierResults.signedTransferTotal,plan.data.rows.map(r=>({containerId:r.containerId,destinationCompanyId:r.destinationCompanyId,landed:r.cost!.landed})));
  if(auditDigest(projection)!==auditDigest(plan.data.groupBridgeProjection))throw new Error("Group clearing projection changed");
  const resaleAccounts=new Map<number,{receivable:number;payable:number}>();
  for(const row of plan.data.rows){
    const p=baseline.data.documents.policies.find(p=>p.id===row.policyId);
    if(!p?.sourceReceivableAccountId||!p.destinationSupplierId)throw new Error("Resale account evidence unavailable");
    const prior=resaleAccounts.get(row.destinationCompanyId);
    if(prior&&(prior.receivable!==p.sourceReceivableAccountId||prior.payable!==p.destinationSupplierId))throw new Error("Conflicting resale pair accounts");
    resaleAccounts.set(row.destinationCompanyId,{receivable:p.sourceReceivableAccountId,payable:p.destinationSupplierId});
  }
  const propertiesAccounts=[...clearingPairs.values()].map(p=>p.targetId).concat([...resaleAccounts.values()].map(p=>p.receivable));
  if(new Set(propertiesAccounts).size!==propertiesAccounts.length)throw new Error("Properties clearing and receivable accounts must be distinct per company pair");
  // Also compare the old parent even if only subsidiaries are selected.
  const captureControls=async()=>{
    const controls=[];
    for(const companyId of controlledCompanies){await assertTransactionCompanyScope(tx,companyId);controls.push(await collectCutoverCompanyControls(tx,companyId,asOf));}
    return controls;
  };
  const before=await captureControls();
  const createdStock=new Map<string,number>();
  const results:Array<{containerId:number;tradeId:number;sourcePoId:number;destinationPoId:number;cost:string;originalPurchaseVoucherId:number;originalGitVoucherId:number|null;postedVoucherIds:number[];manifestDigest:string}>=[];
  const expectedDeltas:Array<{companyId:number;kind:"ledger"|"supplier";id:number;amount:string}>=[];
  for(const row of plan.data.rows){
    if(!row.cost||(!row.capitalization&&!row.periodicEvidence)||row.originalPoIds.length!==1||!row.originalSupplierId||!row.policyId||!row.confirmation)throw new Error("Incomplete OTW plan");
    const destination=row.destinationCompanyId;
    const clearing=clearingPairs.get(destination);
    if(!clearing)throw new Error("Destination clearing pair missing");
    const mapped=supplierMap.get(row.originalSupplierId);
    if(!mapped)throw new Error("Supplier history was not transferred in this transaction");
    const cost=row.cost.landed;
    if(row.capitalization&&row.periodicEvidence)throw new Error("Conflicting original accounting basis");
    const originalPurchaseVoucherId=row.capitalization?.purchaseVoucherId??row.periodicEvidence!.purchaseVoucherId;
    const originalGitVoucherId=row.capitalization?.gitVoucherId??null;
    const old=await assertStillUnreceived(tx,row.containerId,destination,row.originalPoIds[0]);
    const baselinePo=baseline.data.documents.pos.find(p=>p.id===old.po.id);
    const baselineLines=baseline.data.documents.lines.filter(l=>l.line.poId===old.po.id).map(l=>l.line);
    if(auditDigest(old.po)!==auditDigest(baselinePo)||auditDigest(old.originalLines)!==auditDigest(baselineLines))throw new Error("Original PO or lines changed since baseline");
    const [policy]=await tx.select().from(intercompanyRelationshipPolicies).where(eq(intercompanyRelationshipPolicies.id,row.policyId)).for("update");
    if(!policy||policy.version!==row.policyVersion||!policy.tradeEnabled||policy.sourceCompanyId!==properties||policy.destinationCompanyId!==destination||
      policy.baseCurrency!=="USD"||!policy.destinationSupplierId||!policy.destinationGitAccountId||!policy.sourceReceivableAccountId||
      !policy.sourcePurchaseAccountId||!policy.sourceSalesAccountId||!policy.sourceCostAccountId)throw new Error("Trading policy changed");
    const [partner]=await tx.select().from(companyScopedSuppliers).where(and(eq(companyScopedSuppliers.id,policy.destinationSupplierId),eq(companyScopedSuppliers.companyId,destination)));
    if(!partner?.active||partner.deletedAt)throw new Error("Properties partner supplier unavailable");
    const sourceStock=await sourceStockIds(tx,row,properties,createdStock);
    const journals=historicalOtwJournalPlan({cost,erpClearingId:clearing.sourceId,propertiesClearingId:clearing.targetId,
      gitId:policy.destinationGitAccountId,propertiesSupplierId:policy.destinationSupplierId,
      purchaseId:policy.sourcePurchaseAccountId,receivableId:policy.sourceReceivableAccountId,
      salesId:policy.sourceSalesAccountId,cogsId:policy.sourceCostAccountId,
      ...(row.periodicEvidence?{destinationPeriodicPurchaseId:row.periodicEvidence.purchaseAccountId}:{})});
    const post=async(companyId:number,type:string,key:string,lines:ErpVoucherLine[])=>{
      const result=await postErpVoucherTx(tx,{companyId,voucherType:type,voucherDate:asOf,currency:"USD",description:"Historical at-cost OTW "+old.physical.containerNumber+" — "+key,
        source:{type:"properties-historical-otw-"+key,id:row.containerId},actor:{userId:actor.userId,username:actor.username,reason:request.reason},lines});
      if(result.replayed)throw new Error("Historical OTW posting identity already exists");
      return result.voucher.id;
    };
    const release=await post(destination,"Journal",row.periodicEvidence?"release-old-purchases":"release-old-git",journals.erpRelease);
    const destinationVoucher=await post(destination,"Purchase","destination",journals.destinationPurchase);
    const originalVoucher=await post(properties,"Purchase","source-po",journals.sourcePurchase);
    const sale=await post(properties,"Sales","sale",journals.sourceSale);
    const costVoucher=await post(properties,"Journal","cost",journals.sourceCost);
    const postedVoucherIds=[release,destinationVoucher,originalVoucher,sale,costVoucher];
    // The same canonical container ID is moved, not duplicated. The supplier
    // tracking-default trigger may replace three display fields: restore the
    // original values and verify the full remaining record byte-for-byte.
    await assertTransactionCompanyScope(tx,properties);
    await tx.update(containers).set({companyId:properties,supplierId:mapped.targetSupplierId}).where(eq(containers.id,row.containerId));
    await tx.update(containers).set({shopName:old.physical.shopName,agent:old.physical.agent,dutyFee:old.physical.dutyFee}).where(eq(containers.id,row.containerId));
    const [moved]=await tx.select().from(containers).where(eq(containers.id,row.containerId));
    const unchangedPhysical=(p:typeof old.physical)=>{const {companyId:_company,supplierId:_supplier,...rest}=p;return rest;};
    if(!moved||moved.companyId!==properties||moved.supplierId!==mapped.targetSupplierId||auditDigest(unchangedPhysical(old.physical))!==auditDigest(unchangedPhysical(moved)))throw new Error("Container tracking or original operational evidence changed");
    const {id:_poId,createdAt:_created,...fields}=old.po;
    // Historical freight was credited in its original owner's voucher. Keep
    // that immutable evidence in the manifest; the linked resale has no new
    // separate freight payment and must not carry another tenant's account ID.
    const resaleFreight={freightPaidBy:"supplier",freightOwnAccountId:null,freightParentAccountId:null};
    const [sourcePo]=await tx.insert(purchaseOrders).values({...fields,...resaleFreight,poNumber:row.sourcePoNumber!,companyId:properties,supplierId:mapped.targetSupplierId,voucherId:originalVoucher}).returning();
    const links:Array<{sourceLineId:number;destinationLineId:number;originalPoLineId:number}>=[];
    for(const line of old.originalLines){
      const {id,createdAt:_createdLine,...lineFields}=line;
      const stockItemId=sourceStock.get(id);
      if(!stockItemId)throw new Error("Original stock line is unmapped");
      const [inserted]=await tx.insert(poLineItems).values({...lineFields,poId:sourcePo.id,stockItemId}).returning({id:poLineItems.id});
      links.push({sourceLineId:inserted.id,destinationLineId:id,originalPoLineId:id});
    }
    await assertTransactionCompanyScope(tx,destination);
    const [destinationPo]=await tx.update(purchaseOrders).set({...resaleFreight,supplierId:policy.destinationSupplierId,voucherId:destinationVoucher}).where(and(eq(purchaseOrders.id,old.po.id),eq(purchaseOrders.companyId,destination))).returning();
    if(!destinationPo)throw new Error("Original ERP destination PO could not be preserved");
    await assertTransactionCompanyScope(tx,properties);
    const manifest={version:"historical-po-source-manifest-v2",accountingPolicy:historicalPolicySnapshot(policy),destinationPurchaseVoucherId:destinationVoucher,sourcePurchaseVoucherId:originalVoucher,sourceSaleVoucherId:sale,sourceCostVoucherId:costVoucher,originalReleaseVoucherId:release,baselineDigest:baseline.digest,planDigest:plan.digest,container:old.physical,
      originalPo:old.po,originalLines:old.originalLines,capitalization:row.capitalization,periodicEvidence:row.periodicEvidence,stockMapping:row.stock,
      confirmedLandedCost:cost,chargeEvidence:row.confirmation.evidence,parentProof:row.confirmation.parentProof??null,supplierHistoryDigest:mapped.historyDigest,
      sourcePoId:sourcePo.id,sourcePoNumber:sourcePo.poNumber,destinationPoId:destinationPo.id,lineLinks:links,postedVoucherIds};
    const manifestDigest=auditDigest(manifest);
    const [batch]=await tx.insert(intercompanyImportBatches).values({sourceCompanyId:properties,originKind:"historical-po",
      fileName:"historical-po-"+row.containerId+".json",fileSha256:manifestDigest,requestFingerprint:plan.digest,
      state:"confirmed",createdBy:actor.userId,confirmedAt:new Date()}).returning();
    const [trade]=await tx.insert(intercompanyTrades).values({relationshipId:policy.id,physicalContainerId:row.containerId,sourceCompanyId:properties,
      destinationCompanyId:destination,originalSupplierPoId:sourcePo.id,destinationPoId:destinationPo.id,state:"pending"}).returning();
    await tx.insert(intercompanyTradeSourcePos).values({tradeId:trade.id,sourcePoId:sourcePo.id,originalPoNumber:old.po.poNumber});
    await tx.insert(intercompanyTradeLineLinks).values(links.map(link=>({...link,tradeId:trade.id,originalExcelRow:null})));
    await tx.insert(intercompanyImportBatchContainers).values({batchId:batch.id,containerNumber:old.physical.containerNumber,destinationCompanyId:destination,
      physicalContainerId:row.containerId,tradeId:trade.id,confirmedLandedCost:cost,chargesConfirmed:true,chargeEvidenceReference:row.confirmation.evidence});
    await tx.insert(intercompanyAuditEvents).values({eventKey:historicalOtwKey(row.containerId),eventType:HISTORICAL_OTW_EVENT,
      sourceCompanyId:properties,relationshipId:policy.id,actorUserId:actor.userId,sourceReference:String(trade.id),
      payload:{manifestDigest,manifest,tradeId:trade.id,technicalProfitNetting:true,sourcePurchaseVoucherId:originalVoucher,
        sourceSaleVoucherId:sale,sourceCostVoucherId:costVoucher,destinationVoucherId:destinationVoucher,originalReleaseVoucherId:release,
        noNewExternalLiability:true,rehearsalOnly:true}});
    await tx.update(intercompanyTrades).set({state:"active"}).where(eq(intercompanyTrades.id,trade.id));
    const data=await loadTradeTx(tx,trade.id,false);
    assertPhase5MirroredLines(data.source.flatMap(g=>g.lines),data.destination.lines,data.links);
    if(data.physical.id!==row.containerId||data.destination.po.id!==old.po.id)throw new Error("Canonical identity not preserved");
    expectedDeltas.push({companyId:destination,kind:"ledger",id:clearing.sourceId,amount:cost},
      {companyId:destination,kind:"supplier",id:policy.destinationSupplierId,amount:exactAmount(cost).negated().toFixed(2)},
      {companyId:properties,kind:"ledger",id:clearing.targetId,amount:exactAmount(cost).negated().toFixed(2)},
      {companyId:properties,kind:"ledger",id:policy.sourceReceivableAccountId,amount:cost});
    results.push({containerId:row.containerId,tradeId:trade.id,sourcePoId:sourcePo.id,destinationPoId:destinationPo.id,cost,
      originalPurchaseVoucherId,originalGitVoucherId,postedVoucherIds,manifestDigest});
  }
  const after=await captureControls();
  assertHistoricalOtwControls(before,after,expectedDeltas);
  const balance=(companyId:number,kind:"ledger"|"supplier",id:number)=>{
    const original=baseline.data.controls.find(c=>c.companyId===companyId),current=after.find(c=>c.companyId===companyId);
    if(!original||!current)throw new Error("Missing company bridge controls");
    return {before:original.ledger.find(l=>l.kind===kind&&l.id===id)?.historicalBaseClosing??"0.00",after:current.ledger.find(l=>l.kind===kind&&l.id===id)?.historicalBaseClosing??"0.00"};
  };
  const groupBridge=projection.pairs.filter(p=>clearingPairs.has(p.companyId)).map(p=>{
    const ids=clearingPairs.get(p.companyId)!,resale=resaleAccounts.get(p.companyId);
    return {...assertHistoricalPairBridge(p,balance(p.companyId,"ledger",ids.sourceId),balance(properties,"ledger",ids.targetId),resale?{
      receivable:balance(properties,"ledger",resale.receivable),payable:balance(p.companyId,"supplier",resale.payable)}:undefined),erpClearingAccountId:ids.sourceId,propertiesClearingAccountId:ids.targetId,propertiesReceivableAccountId:resale?.receivable??null,destinationSupplierId:resale?.payable??null};
  });
  await assertOriginalVoucherEvidence(tx,baseline,controlledCompanies);
  const protectedAfter=await captureProtectedContainerHistory(tx,protectedCompanies,request.containerIds);
  const protectedHistory=assertProtectedContainerHistory(protectedBefore,protectedAfter);
  await assertTransactionCompanyScope(tx,properties);
  return {groupBridge,planDigest:plan.digest,results,supplierResults,protectedHistory,landedTotal:plan.data.landedTotal,markup:"0.00",noInventoryOrCashMovement:true,
    noOpeningBalanceEdit:true,legacyLifecycleHeld:true,rehearsalOnly:true};
}
