import { auditDigest, exactAmount, validCutoverDate } from "./cutoverAuditCore";
import { prepareSupplierTransferPlan,type CutoverBaseline,type SupplierTransferRequest } from "./supplierTransferPlan";
import { historicalStockAssignments,groupHistoricalStockConflicts,type HistoricalStockAssignment,type HistoricalStockOverride } from "./historicalOtwStockMapping";
import { planScopedHistoricalStock } from "./planScopedHistoricalStock";
import { verifyOriginalOtwCapitalization } from "./historicalOtwCapitalization";
import { verifyLegacyPeriodicPurchase,verifyLegacySubsidiaryPurchase,type HistoricalParentProof } from "./historicalPeriodicPurchaseEvidence";
import { lineTotal } from "./tradeRevisionMath";
import { exactContainerToken } from "./phase2ReviewEvidence";
import { planHistoricalSourcePoNumbers } from "./historicalSourcePoNumbers";
import { projectHistoricalGroupBridge } from "./historicalGroupBridge";
import { reviewRetainedPartnerSuppliers,type RetainedPartnerDecision } from "./retainedPartnerSuppliers";
import { selectHistoricalGroupScope } from "./historicalLifecyclePolicy";
import { unresolvedRetainedPartnerPoIds } from "./receivedPartnerHistory";

export type HistoricalOtwRequest=SupplierTransferRequest&{
  containerIds:number[];
  fullGroup?:boolean;
  retainedPartnerSuppliers?:RetainedPartnerDecision[];
  stockIdentityMode?:"preserve-original-identities";
  sourcePoNumberMode?:"preserve-original-identities";
  matchedParentEvidenceReview?:string;
  stockMappings?:HistoricalStockOverride[];
  confirmations:Array<{containerId:number;cost:string;evidence:string;parentProof?:HistoricalParentProof}>;
};
const chargeKeys=["freight","surcharge","fumigation","documentCharges","discount","otherCharges"] as const;
type Docs=CutoverBaseline["data"]["documents"];
type Phase2Parent=CutoverBaseline["data"]["phase2Review"]["parentReview"][number];

export function exactHistoricalPoCost(po:Pick<Docs["pos"][number],"itemsTotal"|typeof chargeKeys[number]>){
  const goods=exactAmount(po.itemsTotal??"0");
  let charges=exactAmount("0");
  for(const key of chargeKeys){
    const amount=exactAmount(po[key]??"0");
    if(amount.lt(0)||!amount.eq(amount.toDecimalPlaces(2)))throw new Error("Unsupported signed PO charge");
    charges=key==="discount"?charges.minus(amount):charges.plus(amount);
  }
  const total=goods.plus(charges);
  if(!goods.gt(0)||!total.gt(0)||!goods.eq(goods.toDecimalPlaces(2))||!total.eq(total.toDecimalPlaces(2)))throw new Error("Invalid original landed cost");
  return {goods:goods.toFixed(2),charges:charges.toFixed(2),landed:total.toFixed(2)};
}

/** Candidate selection only; the accounting verifier still independently
 * checks the exact original purchase, parent journal and correction legs.
 * A reused PO reference is not an identity without the actual container. */
export function historicalParentProofProposal(d:Docs,po:Docs["pos"][number],row:Phase2Parent|undefined,former:number,landed:string,asOf:string,review:string):HistoricalParentProof|null{
  if(!row||row.status==="held"||row.poId!==po.id||row.companyId!==po.companyId||row.originalParentCompanyId!==former||
    row.parentVoucherId===null||row.parentReceivableAccountId===null||row.candidates.length!==1||
    !row.candidates[0].containerEvidence||row.landed!==landed)return null;
  const base={voucherId:row.parentVoucherId,receivableAccountId:row.parentReceivableAccountId,evidence:review};
  if(!row.localCorrectionReviewRequired){
    try{verifyLegacySubsidiaryPurchase(d,po,former,landed,asOf,base,row);return base;}catch{return null;}
  }
  if(!row.containerNumber)return null;
  const token=row.containerNumber;
  const journals=d.voucherRows.filter(v=>v.companyId===po.companyId&&v.voucherType==="Journal"&&v.currency==="USD"&&!v.deletedAt&&!v.optional&&
    (v.effectiveDate??v.voucherDate)<=asOf&&(exactContainerToken(v.description,token)||
      d.entries.some(e=>e.voucherId===v.id&&e.companyId===po.companyId&&exactContainerToken(e.narration,token))));
  if(journals.length>40)return null;
  const valid:HistoricalParentProof[]=[];
  for(let i=0;i<journals.length;i++)for(let j=i+1;j<journals.length;j++){
    const candidate={...base,localCorrectionVoucherIds:[journals[i].id,journals[j].id]};
    try{const proof=verifyLegacySubsidiaryPurchase(d,po,former,landed,asOf,candidate,row);
      valid.push({...candidate,localCorrectionVoucherIds:proof.localCorrectionVoucherIds});}catch{continue;}
  }
  return valid.length===1?valid[0]:null;
}

export function prepareHistoricalOtwPlan(baseline:CutoverBaseline,request:HistoricalOtwRequest,priorSupplierIds:readonly number[]=[],priorContainerIds:readonly number[]=[]){
  if(baseline.digest!==request.baselineDigest)throw new Error("Stale OTW baseline");
  if(!validCutoverDate(request.postingDate)||request.postingDate!==baseline.data.asOf)throw new Error("Posting date differs from reviewed baseline");
  const data=baseline.data,d=data.documents,erp=data.erpCompanyId,properties=data.propertiesCompanyId;
  const matchedParentReview=request.matchedParentEvidenceReview?.trim();
  if(request.matchedParentEvidenceReview!==undefined&&(!matchedParentReview||matchedParentReview.length<8||matchedParentReview.length>2000))throw new Error("Document the explicit review of original parent evidence");
  const ids=[...new Set(request.containerIds)].sort((a,b)=>a-b);
  if(!ids.length||ids.length!==request.containerIds.length||ids.length>200||ids.some(id=>!Number.isSafeInteger(id)||id<=0))throw new Error("Choose 1–200 distinct canonical containers");
  const confirmations=new Map(request.confirmations.map(c=>[c.containerId,c]));
  const priorNumbers=request.confirmations.flatMap(c=>c.parentProof?.previousContainerNumber===undefined?[]:[c.parentProof.previousContainerNumber.trim().toUpperCase()]);
  if(new Set(priorNumbers).size!==priorNumbers.length)throw new Error("A reviewed previous container number cannot be shared across selected POs");
  if(confirmations.size!==request.confirmations.length||request.confirmations.some(c=>!ids.includes(c.containerId)))throw new Error("Cost evidence must identify a selected container once");
  const stockOverrides=new Map<number,HistoricalStockOverride>();
  for(const override of request.stockMappings??[]){
    if(stockOverrides.has(override.sourceStockItemId)||!Number.isSafeInteger(override.sourceStockItemId)||override.sourceStockItemId<=0)
      throw new Error("Unknown or repeated reviewed article mapping");
    stockOverrides.set(override.sourceStockItemId,override);
  }
  if(stockOverrides.size>3000)throw new Error("Too many reviewed article mappings");
  // Preserving distinct originals does not equate a display name with an article identity.
  // Primary codes and aliases still share the same unambiguous Properties namespace.
  const preserveDistinctCodes=request.stockIdentityMode==="preserve-original-identities";
  const selectedPoIds=new Set(d.pos.filter(po=>ids.includes(po.containerId)).map(po=>po.id));
  const selectedStockIds=new Set(d.lines.filter(r=>selectedPoIds.has(r.line.poId)).map(r=>r.line.stockItemId));
  if([...stockOverrides.keys()].some(id=>!selectedStockIds.has(id)))throw new Error("Reviewed article mapping is outside selected PO lines");
  const sourceNumbers=request.sourcePoNumberMode==="preserve-original-identities"?planHistoricalSourcePoNumbers({selected:d.pos.filter(po=>selectedPoIds.has(po.id)),existingProperties:d.pos.filter(po=>po.companyId===properties)}):new Map<number,string>();
  const phase2Parents=new Map(data.phase2Review.parentReview.map(r=>[r.poId,r]));
  const supplierPlan=prepareSupplierTransferPlan(baseline,request,priorSupplierIds);
  const supplierRows=new Map(supplierPlan.data.rows.map(r=>[r.sourceSupplierId,r]));
  const ledger=(id:number|null|undefined,companyId:number,kind:RegExp)=>id?d.ledgerMasters.find(a=>a.id===id&&a.companyId===companyId&&a.active&&!a.deletedAt&&kind.test(a.accountType)):undefined;
  const rows=ids.map(containerId=>{
    const reasons:string[]=[];
    const c=d.physical.find(x=>x.id===containerId);
    const destination=c?.companyId??erp;
    const destinationTopology=data.topology.find(t=>t.id===destination);
    const child=destination!==erp;
    const authorizedDestination=!!destinationTopology&&destinationTopology.active&&destinationTopology.companyType==="erp"&&
      destinationTopology.baseCurrency==="USD"&&(!child||destinationTopology.parentCompanyId===erp);
    const pair=d.policies.filter(p=>p.sourceCompanyId===properties&&p.destinationCompanyId===destination&&p.relationshipType==="container_trade"&&p.tradeEnabled&&p.baseCurrency==="USD");
    const policy=pair.length===1?pair[0]:null;
    const pos=d.pos.filter(p=>p.containerId===containerId);
    const po=pos.length===1?pos[0]:null;
    let confirmation=confirmations.get(containerId);
    let parentProofProposal:HistoricalParentProof|null=null;
    let cost:ReturnType<typeof exactHistoricalPoCost>|null=null;
    let capitalization:ReturnType<typeof verifyOriginalOtwCapitalization>|null=null;
    let stock:HistoricalStockAssignment[]=[];
    let periodicEvidence:ReturnType<typeof verifyLegacyPeriodicPurchase>|ReturnType<typeof verifyLegacySubsidiaryPurchase>|null=null;
    if(!c||!authorizedDestination||c.deleted||c.status!=="OTW"||c.offloadDate)reasons.push("not-owned-unreceived-otw");
    if(d.receipts.some(r=>r.containerId===containerId)||d.sales.some(r=>r.containerId===containerId)||
      d.voucherRows.some(v=>v.companyId===destination&&(v.voucherNumber==="STOCK-IN-"+containerId||v.voucherNumber.startsWith("STOCK-IN-"+containerId+"-"))))reasons.push("historical-receipt-or-sale-evidence");
    if(d.trades.some(t=>t.physicalContainerId===containerId)||priorContainerIds.includes(containerId))reasons.push("already-linked-or-converted");
    if(d.attachedDocuments.some(doc=>doc.containerId===containerId))reasons.push("attached-documents-require-ownership-mapping");
    if(d.freight.some(f=>f.containerId===containerId)||d.freightPayments.some(f=>f.containerId===containerId))reasons.push("separate-freight-requires-reconciliation");
    if(!po)reasons.push("multi-or-missing-po-group-needs-separate-mapping");
    if(!policy||!ledger(policy.sourceReceivableAccountId,properties,/asset/i)||!ledger(policy.sourcePurchaseAccountId,properties,/expense|cost/i)||
      !ledger(policy.sourceSalesAccountId,properties,/income|sales|revenue/i)||!ledger(policy.sourceCostAccountId,properties,/expense|cost/i)||
      !ledger(policy.destinationGitAccountId,destination,/asset/i)||!policy.destinationSupplierId||
      !d.supplierMasters.some(s=>s.id===policy.destinationSupplierId&&s.companyId===destination&&s.active&&!s.deleted))reasons.push("trading-account-mapping-unavailable");
    if(data.analysis.closedCompanyIds.includes(erp)||data.analysis.closedCompanyIds.includes(destination)||data.analysis.closedCompanyIds.includes(properties))reasons.push("closed-posting-period");
    if(po){
      if(po.companyId!==destination||po.status!=="Open"||po.currency!=="USD"||po.nativeLineCount!==null||
        po.historicalExchangeRate!==null||
        c?.supplierId!==po.supplierId)reasons.push("unsupported-original-po-accounting");
      if(!d.supplierMasters.some(s=>s.id===po.supplierId&&s.companyId===erp&&s.active&&!s.deleted))
        reasons.push("original-supplier-not-owned-by-reviewed-parent");
      if(!child&&(d.parentMarkers.some(m=>m.sourceId===po.companyId+":"+po.poNumber+":parent-intercompany")||
        destinationTopology?.parentCompanyId))reasons.push("legacy-parent-posting-review");
      const supplier=supplierRows.get(po.supplierId);
      if(!supplier||supplier.heldReasons.length||supplier.mapping.action==="hold")reasons.push("supplier-centralization-not-ready");
      if(po.supplierId===policy?.destinationSupplierId)reasons.push("already-intercompany-supplier");
      if(!sourceNumbers.has(po.id)&&d.pos.some(p=>p.companyId===properties&&p.poNumber===po.poNumber))reasons.push("original-po-number-collision");
      try{
        cost=exactHistoricalPoCost(po);
        if(child){parentProofProposal=historicalParentProofProposal(d,po,phase2Parents.get(po.id),erp,cost.landed,request.postingDate,"Unapproved original parent and container-specific accounting evidence");
          if(confirmation&&!confirmation.parentProof&&matchedParentReview&&parentProofProposal)confirmation={...confirmation,parentProof:{...parentProofProposal,evidence:matchedParentReview}};
          if(confirmation?.parentProof&&((confirmation.parentProof.localCorrectionVoucherIds?.length??0)>1)&&(!parentProofProposal||parentProofProposal.localCorrectionVoucherIds?.slice().sort((a,b)=>a-b).join(",")!==confirmation.parentProof.localCorrectionVoucherIds?.slice().sort((a,b)=>a-b).join(",")))throw new Error("Reviewed local correction journals must match the unique original container-specific correction chain");}
        const lines=d.lines.filter(l=>l.line.poId===po.id);
        if(!lines.length||lines.some(({line})=>line.nativeRate!==null||line.nativeLineTotal!==null||
          !lineTotal(line.quantity,line.rate).eq(exactAmount(line.lineTotal))))throw new Error("Original PO line totals do not reconcile");
        const goods=lines.reduce((s,{line})=>s.plus(exactAmount(line.lineTotal)),exactAmount("0"));
        if(!goods.eq(exactAmount(cost.goods)))throw new Error("Goods total differs from original PO");
        if(!c||!exactAmount(c.itemsTotal??"0").eq(exactAmount(cost.goods))||!exactAmount(c.chargesTotal??"0").eq(exactAmount(cost.charges))||
          !exactAmount(c.grandTotal??"0").eq(exactAmount(cost.landed)))throw new Error("Container and PO totals do not reconcile");
        const charges=d.charges.filter(r=>r.containerId===containerId);
        // Extra charge ledgers may have been paid outside the PO; no guessing.
        if(charges.some(r=>r.ledgerAccountId!==null)||charges.reduce((s,r)=>s.plus(exactAmount(r.amount)),exactAmount("0")).eq(exactAmount(cost.charges)) === false)throw new Error("Separate container charges do not match confirmed PO cost");
        if(!confirmation||confirmation.evidence.trim().length<8||confirmation.evidence.length>2000||
          !exactAmount(confirmation.cost).eq(exactAmount(cost.landed)))throw new Error("Explicit landed cost and documentary evidence are required");
        // Prefer existing, exact GIT evidence. Absence of an inventory cutover
        // alone does not disprove a direct GIT posting.
        let gitFailure: unknown;
        if(!child&&policy?.destinationGitAccountId){
          try { capitalization=verifyOriginalOtwCapitalization(d,po,policy.destinationGitAccountId,cost.landed,request.postingDate); }
          catch(error){gitFailure=error;}
        }
        if(capitalization){
          if(po.freightPaidBy!=="supplier"||po.freightOwnAccountId||po.freightParentAccountId)
            reasons.push("capitalized-freight-account-review");
        }else{
          const periodic=d.inventoryCutovers.some(x=>x.companyId===po.companyId&&x.cutover===null)&&
            !d.voucherRows.some(v=>v.companyId===po.companyId&&v.voucherNumber==="GIT-PO-"+po.id)&&
            !d.postingMarkers.some(m=>m.companyId===po.companyId&&m.sourceType==="perpetual-po-git"&&m.sourceId===String(po.id));
          if(periodic){
            periodicEvidence=child?
              verifyLegacySubsidiaryPurchase(d,po,erp,cost.landed,request.postingDate,confirmation.parentProof,phase2Parents.get(po.id)):
              verifyLegacyPeriodicPurchase(d,po,cost.landed,request.postingDate);
            if(periodicEvidence.mode==="legacy-subsidiary-periodic"&&periodicEvidence.needsExplicitParentProof)
              reasons.push("original-parent-journal-and-account-confirmation-required");
            if(!ledger(periodicEvidence.purchaseAccountId,destination,/expense|cost/i))
              reasons.push("periodic-purchases-account-mapping-unavailable");
          }else if(gitFailure)throw gitFailure;
          else reasons.push("original-accounting-basis-unresolved");
        }
      }catch(error){reasons.push(error instanceof Error?error.message:"Cost evidence unresolved");}
      try{stock=historicalStockAssignments(d,po.id,destination,properties,stockOverrides,preserveDistinctCodes);}catch(error){reasons.push(error instanceof Error?error.message:"Stock mapping unresolved");}
    }
    return {containerId,destinationCompanyId:destination,containerNumber:c?.containerNumber??null,originalPoIds:pos.map(p=>p.id),originalSupplierId:po?.supplierId??null,
      originalPoNumber:po?.poNumber??null,sourcePoNumber:po?(sourceNumbers.get(po.id)??po.poNumber):null,policyId:policy?.id??null,policyVersion:policy?.version??null,cost,capitalization,periodicEvidence,stock,
      parentProofProposal,confirmation:confirmation?{...confirmation,evidence:confirmation.evidence.trim()}:null,heldReasons:[...new Set(reasons)].sort()};
  });
  // Check the entire selected set before creating any new source article or PO.
  if(preserveDistinctCodes){
    const scoped=planScopedHistoricalStock(d,properties,rows.flatMap(row=>row.stock));
    for(const row of rows)row.stock=row.stock.map(a=>scoped.get(a.originalPoLineId)??a);
  }
  const stockConflicts=new Set(groupHistoricalStockConflicts(rows.flatMap(row=>row.stock),preserveDistinctCodes));
  const correctionCounts=new Map<number,number>();
  for(const row of rows)if(row.periodicEvidence?.mode==="legacy-subsidiary-periodic")for(const id of row.periodicEvidence.localCorrectionVoucherIds)correctionCounts.set(id,(correctionCounts.get(id)??0)+1);
  const numberCounts=new Map<string,number>();
  const parentCounts=new Map<number,number>();
  for(const row of rows){if(row.sourcePoNumber!==null){const key=row.sourcePoNumber.trim().toLowerCase();numberCounts.set(key,(numberCounts.get(key)??0)+1);}
    if(row.periodicEvidence?.mode==="legacy-subsidiary-periodic"){const id=row.periodicEvidence.parentVoucherId;parentCounts.set(id,(parentCounts.get(id)??0)+1);}}
  for(const row of rows){
    if(row.periodicEvidence?.mode==="legacy-subsidiary-periodic"&&row.periodicEvidence.localCorrectionVoucherIds.some(id=>(correctionCounts.get(id)??0)>1))row.heldReasons.push("shared-historical-correction-journal");
    if(row.stock.some(a=>stockConflicts.has(a.erpStockItemId)))row.heldReasons.push("group-stock-identity-conflict");
    if(row.sourcePoNumber!==null&&(numberCounts.get(row.sourcePoNumber.trim().toLowerCase())??0)>1)row.heldReasons.push("group-source-po-number-collision");
    if(row.periodicEvidence?.mode==="legacy-subsidiary-periodic"&&(parentCounts.get(row.periodicEvidence.parentVoucherId)??0)>1)row.heldReasons.push("shared-original-parent-journal");
    row.heldReasons.sort();
  }
  const ready=rows.filter(r=>!r.heldReasons.length&&r.cost&&(r.capitalization||r.periodicEvidence));
  const total=ready.reduce((sum,r)=>sum.plus(exactAmount(r.cost!.landed)),exactAmount("0")).toFixed(2);
  const fullGroup=request.fullGroup===true;
  const requiredContainers=data.analysis.historicalOtwGroupPreflight.rows.filter(r=>!r.historyOnly&&!r.alreadyLinked).map(r=>r.containerId);
  const outstandingIds=new Set(requiredContainers);
  const retainedPartnerSuppliers=reviewRetainedPartnerSuppliers({ownerCompanyId:erp,fullGroup,decisions:request.retainedPartnerSuppliers??[],
    companies:data.topology,candidates:supplierPlan.data.rows.flatMap(r=>{
      const s=d.supplierMasters.find(x=>x.id===r.sourceSupplierId),balance=data.analysis.supplierRows.find(x=>x.supplierId===r.sourceSupplierId),
        review=data.phase2Review.supplierReview.find(x=>x.sourceSupplierId===r.sourceSupplierId);
      if(!s||!balance||!review)return [];
      const retainedDecision=request.retainedPartnerSuppliers?.find(decision=>decision.sourceSupplierId===s.id);
      return [{sourceSupplierId:s.id,companyId:s.companyId,active:s.active,deleted:s.deleted,signedBalance:balance.total,
        balances:balance.balanceByPostingCompany,verifiedPartnerCompanyIds:[...review.partnerCompanyIds,...review.partnerJournalCompanyIds],
        outstandingPoIds:retainedDecision?unresolvedRetainedPartnerPoIds({
          sourceSupplierId:s.id,partnerCompanyId:retainedDecision.partnerCompanyId,asOf:data.asOf,
          outstandingContainerIds:outstandingIds,pos:d.pos,physical:d.physical,receipts:d.receipts,
        }):d.pos.filter(po=>po.supplierId===s.id&&(outstandingIds.has(po.containerId)||po.status==="Open")).map(po=>po.id),
        mappingAction:r.mapping.action,heldReasons:r.heldReasons}];
    })});
  const retainedIds=new Set(retainedPartnerSuppliers.map(r=>r.sourceSupplierId));
  const requiredSuppliers=d.supplierMasters.filter(s=>s.companyId===erp&&!s.deleted&&!data.analysis.internalSupplierIds.includes(s.id)&&!retainedIds.has(s.id)).map(s=>s.id);
  let supplierIdsToTransfer:number[]=[];const groupHeldReasons:string[]=[];
  try{supplierIdsToTransfer=selectHistoricalGroupScope({fullGroup,selectedContainerIds:ids,requiredContainerIds:requiredContainers,selectedPoSupplierIds:ready.map(r=>r.originalSupplierId!),requiredSupplierIds:requiredSuppliers,readySupplierIds:supplierPlan.data.readySupplierIds});}catch(error){groupHeldReasons.push(error instanceof Error?error.message:"Full group scope unresolved");}
  const heldSupplierIds=fullGroup?requiredSuppliers.filter(id=>!supplierPlan.data.readySupplierIds.includes(id)):[];
  const groupBridgeProjection=groupHeldReasons.length||!supplierIdsToTransfer.length?null:projectHistoricalGroupBridge(erp,
    supplierPlan.data.rows.filter(r=>supplierIdsToTransfer.includes(r.sourceSupplierId)).reduce((sum,r)=>sum.plus(exactAmount(r.balance)),exactAmount("0")).toFixed(2),
    ready.map(r=>({containerId:r.containerId,destinationCompanyId:r.destinationCompanyId,landed:r.cost!.landed})));
  const result={version:preserveDistinctCodes?"historical-otw-v10":"historical-otw-v9",retainedPartnerSuppliers,groupBridgeProjection,fullGroup,groupHeldReasons,heldSupplierIds,stockIdentityMode:preserveDistinctCodes?"original-business-codes-and-scoped-storage":"original-codes-and-aliases",sourcePoNumberMode:request.sourcePoNumberMode??"exact",supplierIdsToTransfer,baselineDigest:baseline.digest,supplierPlanDigest:supplierPlan.digest,
    erpCompanyId:erp,propertiesCompanyId:properties,postingDate:request.postingDate,reason:request.reason.trim(),
    rows,readyContainerIds:ready.map(r=>r.containerId),landedTotal:total,markup:"0.00",
    postingAuthorized:false,requiresSupplierCentralization:true,clearingRemainderRequiresReview:true};
  return {digest:auditDigest(result),data:result};
}
