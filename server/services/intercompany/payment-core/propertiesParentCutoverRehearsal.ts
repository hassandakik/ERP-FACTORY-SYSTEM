import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { eq,inArray,or,sql } from "drizzle-orm";
import { companies,companySettings,systemSettings,ledgerAccounts,intercompanyAccountLinks,intercompanyRelationshipPolicies,
  intercompanyAuditEvents,propertiesPurchasingEnrollments,propertiesCutoverPoHistory,propertiesCutoverVoucherHistory,propertiesCutoverReportingPairs } from "@shared/schema";
import { db,type DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { getDatabaseScopeRuntimeContext } from "../../security/databaseScopeRuntimeContext";
import { buildPropertiesCutoverWorkpaper } from "./propertiesCutoverWorkpaper";
import { capturePropertiesConsolidationTx, runPinnedPropertiesRehearsal } from "./propertiesCutoverPinnedReports";
import { assertPropertiesCutoverConsolidation } from "./propertiesCutoverConsolidation";
import { TradingImportError } from "../container-trading-workbook/containerTradingWorkbook";
import { auditDigest, exactAmount } from "./cutoverAuditCore";
import { cutoverWriterIsRehearsal, isProductionCutoverWriter } from "../propertiesTestCutoverAuthority";
import { collectCutoverCompanyControls } from "./collectCutoverCompanyControls";
import { assertHistoricalOtwControls } from "./historicalOtwPostChecks";
import { assertOriginalVoucherEvidence } from "./assertOriginalVoucherEvidence";
import { applyHistoricalOtwRehearsalTx } from "./applyHistoricalOtwRehearsalTx";
import { prepareHistoricalOtwPlan,type HistoricalOtwRequest } from "./prepareHistoricalOtwPlan";
import { applyPropertiesTradingSetupRehearsalTx } from "./propertiesTradingSetupRehearsal";
import { loadPropertiesCutoverBaselineTx,withPropertiesCutoverAuditScope,type AuditInput } from "../capture-cutover-baseline/capturePropertiesCutoverBaseline";
import { preparePropertiesParentCutoverPlan,type ParentCutoverRequest } from "../prepare-parent-cutover-plan/preparePropertiesParentCutoverPlan";
import type { CutoverBaseline } from "./supplierTransferPlan";
import type { CutoverActor } from "./applySupplierTransferRehearsalTx";
import { verifyOtwPoReferenceScope } from "./verifyOtwPoReferenceScope";

async function ensureExactCreditPair(tx:DbTransaction,sourceCompanyId:number,sourceLedgerAccountId:number,destCompanyId:number,destLedgerAccountId:number,label:string){
  const ids=[sourceLedgerAccountId,destLedgerAccountId];
  const rows=await tx.select().from(intercompanyAccountLinks).where(or(inArray(intercompanyAccountLinks.sourceLedgerAccountId,ids),inArray(intercompanyAccountLinks.destLedgerAccountId,ids))).for("update");
  const exact=(r:typeof rows[number])=>r.active&&(
    (r.sourceCompanyId===sourceCompanyId&&r.sourceLedgerAccountId===sourceLedgerAccountId&&r.destCompanyId===destCompanyId&&r.destLedgerAccountId===destLedgerAccountId)||
    (r.destCompanyId===sourceCompanyId&&r.destLedgerAccountId===sourceLedgerAccountId&&r.sourceCompanyId===destCompanyId&&r.sourceLedgerAccountId===destLedgerAccountId));
  if(rows.some(r=>!exact(r)))throw new Error("Credit account already linked to another pair or inactive link");
  if(rows.length)return rows.map(r=>r.id).sort((a,b)=>a-b)[0];
  const [link]=await tx.insert(intercompanyAccountLinks).values({sourceCompanyId,sourceLedgerAccountId,destCompanyId,destLedgerAccountId,label,active:true}).returning({id:intercompanyAccountLinks.id});
  return link.id;
}

async function newZeroOpeningCredit(tx:DbTransaction,companyId:number,code:string,name:string,accountType:"Asset"|"Liability"){
  await assertTransactionCompanyScope(tx,companyId);
  const [row]=await tx.insert(ledgerAccounts).values({companyId,code,name,accountType,active:true,openingBalance:"0.00",openingBalanceSide:accountType==="Asset"?"Dr":"Cr"}).returning({id:ledgerAccounts.id});
  return row.id;
}

type RehearsalRequest={parent:ParentCutoverRequest;otw:HistoricalOtwRequest;expectedParentDigest:string;expectedOtwDigest:string};
type CutoverChecks = { verifyProductionPoReferences?: true };

/** One rollback-only transaction, with Phase 4 actually executed first.
 * A client cannot supply a boolean or a fabricated completion certificate.
 * Phase 6 must supply a release/backup gate before any real activation. */
export async function applyPropertiesParentCutoverRehearsalTx(tx:DbTransaction,baseline:CutoverBaseline,input:RehearsalRequest,actor:CutoverActor,checks:CutoverChecks={}){
  const rehearsalOnly = cutoverWriterIsRehearsal(tx, actor);
  const plan=preparePropertiesParentCutoverPlan(baseline,input.parent);
  if(plan.digest!==input.expectedParentDigest||plan.data.heldReasons.length||input.otw.fullGroup!==true)
    throw new Error("Parent plan is stale, held, or lacks full Phase 4 group scope");
  const {data}=baseline,{topology,pairRows,historicalPos}=plan.data;
  for(const retained of input.otw.retainedPartnerSuppliers??[]){
    if(!topology.reviewedChildren.some(c=>c.companyId===retained.partnerCompanyId&&c.companyType==="supplier_partner"&&c.decision?.action==="keep"))throw new Error("Retained supplier history requires an explicit matching separate partner keep decision");
  }
  const properties=data.propertiesCompanyId,former=data.erpCompanyId;
  const existing=await tx.select().from(propertiesPurchasingEnrollments).for("update");
  if(existing.length)throw new Error("Existing Properties cutover enrollment requires separate recovery");
  const current=await tx.select({id:companies.id,name:companies.name,code:companies.code,parentCompanyId:companies.parentCompanyId,
    companyType:companies.companyType,active:companies.active,baseCurrency:companies.baseCurrency}).from(companies).orderBy(companies.id).for("update");
  if(auditDigest(current)!==auditDigest(data.topology))throw new Error("Company topology changed since baseline");
  const [global]=await tx.select().from(systemSettings).where(eq(systemSettings.key,"parentCompanyId")).for("update");
  if(global?.value!==topology.globalParentBefore)throw new Error("Original global parent changed");
  // The Phase 4 implementation itself verifies complete supplier/OTW scope.
  // If any row is held or the accounting checks fail, nothing below runs.
  const otw=await applyHistoricalOtwRehearsalTx(tx,baseline,input.otw,input.expectedOtwDigest,actor);
  const required=plan.data.outstandingOtwContainerIds;
  const converted=otw.results.map(r=>r.containerId).sort((a,b)=>a-b);
  if(auditDigest(required)!==auditDigest(converted))throw new Error("Full group OTW conversion did not reconcile");
  const allCompanyIds=data.topology.map(c=>c.id);
  const captureControls=async()=>{
    const controls=[];
    for(const companyId of allCompanyIds){
      await assertTransactionCompanyScope(tx,companyId);
      controls.push(await collectCutoverCompanyControls(tx,companyId,data.asOf));
    }
    return controls;
  };
  const before=await captureControls();
  // Account changes below are metadata/new zero-opening ledgers only.
  const pairs=[];
  for(const row of pairRows){
    await assertTransactionCompanyScope(tx,row.companyId);
    const [policy]=await tx.select().from(intercompanyRelationshipPolicies)
      .where(eq(intercompanyRelationshipPolicies.id,row.relationshipId!)).for("update");
    if(!policy||!policy.tradeEnabled||policy.version!==row.relationshipVersion||policy.destinationCompanyId!==row.companyId||
       policy.sourceCompanyId!==properties||policy.destinationSupplierId!==row.resaleSupplierId||policy.sourceReceivableAccountId!==row.sourceReceivableAccountId)
      throw new Error("Reviewed trading policy changed");
    const [settings]=await tx.select().from(companySettings).where(eq(companySettings.companyId,row.companyId)).for("update");
    if((settings?.parentCreditAccountId??null)!==row.oldCreditAccountId)throw new Error("Original child credit setting changed");
    const childCreditId=await newZeroOpeningCredit(tx,row.companyId,row.newCreditPair.childCode,"Properties Credit — separate parent account","Liability");
    const parentReceivableId=await newZeroOpeningCredit(tx,properties,row.newCreditPair.parentCode,row.companyName+" — Properties parent account","Asset");
    let legacyLinkId:number|null=null;
    if(row.oldCreditAccountId!==null&&row.oldParentReceivableAccountId!==null){
      legacyLinkId=await ensureExactCreditPair(tx,former,row.oldParentReceivableAccountId,row.companyId,row.oldCreditAccountId,"Properties cutover: archived original parent credit");
    }
    const newLinkId=await ensureExactCreditPair(tx,properties,parentReceivableId,row.companyId,childCreditId,"Properties cutover: separate new parent credit");
    await assertTransactionCompanyScope(tx,row.companyId);
    await tx.insert(companySettings).values({companyId:row.companyId,parentCreditAccountId:childCreditId})
      .onConflictDoUpdate({target:companySettings.companyId,set:{parentCreditAccountId:childCreditId,updatedAt:new Date()}});
    pairs.push({...row,childCreditId,parentReceivableId,legacyLinkId,newLinkId});
  }
  // Freeze ORIGINAL PO identities and original supplier-tagged voucher history,
  // not the newly created resale vouchers. Unknown parent provenance is held.
  const voucherIds=new Set<number>();
  for(const row of historicalPos){
    if(row.originalPurchaseVoucherId!==null)voucherIds.add(row.originalPurchaseVoucherId);
    if(row.originalParentVoucherId!==null)voucherIds.add(row.originalParentVoucherId);
  }
  const oldSupplierIds=new Set(otw.supplierResults.results.map(r=>r.sourceSupplierId));
  for(const line of data.documents.entries)if(line.supplierId!==null&&oldSupplierIds.has(line.supplierId))voucherIds.add(line.voucherId);
  // Original subsidiary corrections and legacy parent journals are still
  // protected even when a marker is absent (their supplier/credit rows are
  // captured in the baseline). Include journals touching a reviewed old pair.
  const oldAccounts=new Set(pairs.flatMap(p=>[p.oldCreditAccountId,p.oldParentReceivableAccountId].filter((id):id is number=>id!==null)));
  for(const line of data.documents.entries)if(line.ledgerAccountId!==null&&oldAccounts.has(line.ledgerAccountId))voucherIds.add(line.voucherId);
  const archived=data.documents.voucherRows.filter(v=>voucherIds.has(v.id));
  if(archived.length!==voucherIds.size)throw new Error("Incomplete historical voucher ownership evidence");
  const convertedPoIds=new Set(otw.results.map(r=>r.destinationPoId));
  const unconvertedHistory=historicalPos.filter(row=>!convertedPoIds.has(row.poId));
  const archivedPoIds: number[] = [];
  for(let start=0;start<unconvertedHistory.length;start+=1000){
    const insert = tx.insert(propertiesCutoverPoHistory).values(unconvertedHistory.slice(start,start+1000).map(row=>({
      poId:row.poId,companyId:row.companyId,originalPoNumber:row.originalPoNumber,
      originalPurchaseVoucherId:row.originalPurchaseVoucherId,originalParentCompanyId:row.originalParentCompanyId,
      originalParentVoucherId:row.originalParentVoucherId,status:row.status,cutoverDigest:plan.digest,
    })));
    if (checks.verifyProductionPoReferences) {
      const inserted = await insert.returning({ poId: propertiesCutoverPoHistory.poId });
      archivedPoIds.push(...inserted.map((row) => row.poId));
    } else {
      await insert;
    }
  }
  const poReferenceScope = checks.verifyProductionPoReferences ? verifyOtwPoReferenceScope({
    original: data.documents.pos,
    enrolledCompanyIds: topology.enrolledCompanyIds,
    retainedCompanyIds: (input.otw.retainedPartnerSuppliers ?? []).map((item) => item.partnerCompanyId),
    selectedContainerIds: input.otw.containerIds,
    convertedPoIds: otw.results.map((row) => row.destinationPoId),
    archivedPoIds,
  }) : null;
  for(let start=0;start<archived.length;start+=1000){
    await tx.insert(propertiesCutoverVoucherHistory).values(archived.slice(start,start+1000).map(v=>({voucherId:v.id,companyId:v.companyId,cutoverDigest:plan.digest})));
  }
  // Explicitly detach Properties FIRST if it used to be a child.
  for(const change of topology.changes){
    await tx.update(companies).set({parentCompanyId:change.newParentId}).where(eq(companies.id,change.companyId));
  }
  await tx.update(systemSettings).set({value:topology.globalParentAfter,updatedAt:new Date()}).where(eq(systemSettings.key,"parentCompanyId"));
  // The trusted database scope omits its primary company from the secondary
  // list. Once we switch current_company_id to an ERP child, enrollment
  // triggers must still see both verified account owners. Include the original
  // primary for this transaction only; never enable maintenance or add an
  // unapproved company. FORCE RLS and the enrollment triggers stay enabled.
  const scope=getDatabaseScopeRuntimeContext();
  if(scope?.kind==="tenant"){
    const allowed=[...new Set([scope.companyId,...scope.authorizedCompanyIds])].sort((a,b)=>a-b);
    if(scope.scopeMode!=="authorized-companies"||scope.companyId!==properties||pairs.some(pair=>!allowed.includes(pair.companyId)))
      throw new Error("Parent enrollment requires the verified Properties and ERP company scope");
    await tx.execute(sql`SELECT set_config('app.authorized_company_ids', ${allowed.join(",")}, true)`);
  }
  for(const pair of pairs){
    await assertTransactionCompanyScope(tx,pair.companyId);
    await tx.insert(propertiesPurchasingEnrollments).values({
      erpCompanyId:pair.companyId,propertiesCompanyId:properties,formerParentCompanyId:pair.oldParentId,
      relationshipId:pair.relationshipId!,formerChildCreditAccountId:pair.oldCreditAccountId,
      formerParentReceivableAccountId:pair.oldParentReceivableAccountId,newChildCreditAccountId:pair.childCreditId,
      newParentReceivableAccountId:pair.parentReceivableId,cutoverDigest:plan.digest,effectiveDate:data.asOf,
    });
  }
  const exactPairs:typeof propertiesCutoverReportingPairs.$inferInsert[]=[];
  for(const pair of pairs){
    const base={erpCompanyId:pair.companyId,rightCompanyId:pair.companyId,cutoverDigest:plan.digest,effectiveDate:data.asOf};
    exactPairs.push({...base,pairKind:"new-credit",leftCompanyId:properties,leftLedgerAccountId:pair.parentReceivableId,rightLedgerAccountId:pair.childCreditId});
    if(pair.oldParentId!==null&&pair.oldCreditAccountId!==null&&pair.oldParentReceivableAccountId!==null)
      exactPairs.push({...base,pairKind:"legacy-credit",leftCompanyId:pair.oldParentId,leftLedgerAccountId:pair.oldParentReceivableAccountId,rightLedgerAccountId:pair.oldCreditAccountId});
    if(!pair.sourceReceivableAccountId||!pair.resaleSupplierId)throw new Error("Verified resale reporting pair missing");
    exactPairs.push({...base,pairKind:"resale",leftCompanyId:properties,leftLedgerAccountId:pair.sourceReceivableAccountId,rightSupplierId:pair.resaleSupplierId});
    const bridge=otw.groupBridge.find(b=>b.companyId===pair.companyId);
    if(bridge)exactPairs.push({...base,pairKind:"migration-clearing",leftCompanyId:properties,leftLedgerAccountId:bridge.propertiesClearingAccountId,rightLedgerAccountId:bridge.erpClearingAccountId});
  }
  await assertTransactionCompanyScope(tx,properties);
  const registeredReportingPairs=await tx.insert(propertiesCutoverReportingPairs).values(exactPairs).returning();
  const finalTopology=await tx.select({id:companies.id,name:companies.name,parentCompanyId:companies.parentCompanyId,companyType:companies.companyType,active:companies.active,baseCurrency:companies.baseCurrency}).from(companies).orderBy(companies.id);
  const intended=topology.topologyAfter.map(({id,name,parentCompanyId,companyType,active,baseCurrency})=>({id,name,parentCompanyId,companyType,active,baseCurrency}));
  if(auditDigest(finalTopology)!==auditDigest(intended))throw new Error("Parent topology did not reconcile");
  const [globalAfter]=await tx.select().from(systemSettings).where(eq(systemSettings.key,"parentCompanyId"));
  if(globalAfter?.value!==topology.globalParentAfter)throw new Error("Global parent did not reconcile");
  const after=await captureControls();
  assertHistoricalOtwControls(before,after,[]);
  const reportingWorkpaper=buildPropertiesCutoverWorkpaper(registeredReportingPairs,data.controls,after);
  await assertOriginalVoucherEvidence(tx,baseline,allCompanyIds);
  await assertTransactionCompanyScope(tx,properties);
  await tx.insert(intercompanyAuditEvents).values({
    eventKey:"properties-parent-cutover:v1:"+former,eventType:rehearsalOnly?"properties-parent-cutover-rehearsal":isProductionCutoverWriter(tx)?"properties-parent-cutover-production-committed":"properties-parent-cutover-test-committed",
    sourceCompanyId:properties,actorUserId:actor.userId,sourceReference:String(former),
    payload:{planDigest:plan.digest,baselineDigest:baseline.digest,otwPlanDigest:otw.planDigest,topology:topology.changes,reportingPairs:registeredReportingPairs,reportingWorkpaper,
      pairs,archivedPoCount:unconvertedHistory.length,archivedVoucherCount:archived.length,openingBalancesEdited:false,rehearsalOnly}
  });
  return {planDigest:plan.digest,otwPlanDigest:otw.planDigest,topology:topology.changes,pairs,registeredReportingPairs,reportingWorkpaper,
    otwSummary:{containerIds:converted,landedTotal:otw.landedTotal,
      supplierIds:otw.supplierResults.results.map(r=>r.sourceSupplierId).sort((a,b)=>a-b),
      signedTransferTotal:otw.supplierResults.signedTransferTotal,
      originalLineCount:data.documents.lines.filter(row=>convertedPoIds.has(row.line.poId)).length,
      protectedHistory:otw.protectedHistory,
      containers:otw.results,suppliers:otw.supplierResults.results},
    archivedPoCount:unconvertedHistory.length,archivedVoucherCount:archived.length,convertedContainers:converted.length,poReferenceScope,
    originalBalancesUnchangedByParentSwitch:true,productionActivationAuthorized:false,rehearsalOnly};
}

/** Never called by an HTTP mutation route. Always rolls back, even on success. */
export async function rehearsePropertiesParentCutover(input:AuditInput&RehearsalRequest&{username:string}){
  if(process.env.NODE_ENV!=="test"||!hasRolePermission(input.role, "system.developer"))throw new Error("Parent cutover rehearsal requires disposable Developer environment");
  class Rollback extends Error{
    constructor(readonly result:Awaited<ReturnType<typeof applyPropertiesParentCutoverRehearsalTx>>){super("Rollback Properties parent rehearsal");}
  }
  return withPropertiesCutoverAuditScope(input,async ids=>{
    try{
      await db.transaction(async tx=>{
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${"properties-supplier-centralization:"+input.erpCompanyId}))`);
        await tx.execute(sql`SELECT pg_advisory_xact_lock(741235,${input.propertiesCompanyId})`);
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('properties-parent-cutover'))`);
        const baseline=await loadPropertiesCutoverBaselineTx(tx,input,ids);
        const result=await applyPropertiesParentCutoverRehearsalTx(tx,baseline,input,input);
        await tx.execute(sql.raw("SET CONSTRAINTS ALL IMMEDIATE"));
        throw new Rollback(result);
      },{isolationLevel:"serializable"});
      throw new Error("Parent cutover rehearsal did not roll back");
    }catch(error){if(error instanceof Rollback)return {...error.result,rolledBack:true};throw error;}
  });
}

/** First-time setup and complete cutover in ONE serializable disposable
 * transaction. The reviewed setup has no generated IDs yet; rederive the
 * parent and OTW plans only after actual account IDs exist. This is rehearsal,
 * not authority to use generated IDs or a new plan digest in production.
 */
export type ProvisionedCutoverInput = AuditInput & {
  parent: ParentCutoverRequest; otw: HistoricalOtwRequest;
  expectedOriginalParentDigest: string; expectedProvisioningDigest: string;
  provisioningEvidence: string; username: string;
  expectedOriginalOtwDigest?: string; expectedContainerCount?: number; expectedLandedTotal?: string;
};

/** Shared full transaction. Writers independently require either a rehearsal
 * or the capability bound to an explicitly authorized isolated test transaction.
 */
export async function applyPropertiesCutoverWithProvisioningTx(tx: DbTransaction, input: ProvisionedCutoverInput, ids: number[], checks: CutoverChecks = {}) {
  cutoverWriterIsRehearsal(tx, input);
  const strictReportScope = isProductionCutoverWriter(tx) || checks.verifyProductionPoReferences === true;
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${"properties-supplier-centralization:"+input.erpCompanyId}))`);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(741235,${input.propertiesCompanyId})`);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('properties-parent-cutover'))`);
  const original=await loadPropertiesCutoverBaselineTx(tx,input,ids);
  if(original.digest!==input.parent.baselineDigest||original.digest!==input.otw.baselineDigest||input.otw.fullGroup!==true)
    throw new TradingImportError(
      409, "Accounting evidence changed. Capture a fresh baseline and review again.", "PROPERTIES_CUTOVER_BASELINE_STALE"
    );
  const parentBefore=preparePropertiesParentCutoverPlan(original,input.parent);
  if(parentBefore.digest!==input.expectedOriginalParentDigest||parentBefore.data.tradingSetup.digest!==input.expectedProvisioningDigest||
     parentBefore.data.heldReasons.some(reason=>!/^\d+:(verified-properties-partner-policy-required|verified-distinct-trading-ledgers-required)$/.test(reason)))
    throw new Error("Parent review has unresolved non-provisioning holds or changed evidence");
  if (input.expectedOriginalOtwDigest !== undefined) {
    const originalOtw = prepareHistoricalOtwPlan(original, input.otw);
    if (originalOtw.digest !== input.expectedOriginalOtwDigest)
      throw new Error("The reviewed OTW plan changed; capture and review it again");
    const selected = [...input.otw.containerIds].sort((a,b)=>a-b);
    if (auditDigest(selected) !== auditDigest(parentBefore.data.outstandingOtwContainerIds))
      throw new Error("Only the complete reviewed unreceived OTW scope may be transferred");
    const total = selected.reduce((sum, id) => {
      const container = original.data.documents.physical.find(row => row.id === id);
      if (!container || container.status !== "OTW" || container.deleted || container.offloadDate)
        throw new Error("Selected container is not unreceived OTW: " + id);
      return sum.plus(exactAmount(container.grandTotal ?? "0"));
    }, exactAmount("0")).toFixed(2);
    if (selected.length !== input.expectedContainerCount || total !== input.expectedLandedTotal)
      throw new Error("Reviewed test container count or landed total changed");
  }
  const reportCompanyIds=[input.propertiesCompanyId,...parentBefore.data.topology.enrolledCompanyIds].sort((a,b)=>a-b);
  const reportBefore=await capturePropertiesConsolidationTx(tx,input.propertiesCompanyId,reportCompanyIds,input.asOf,strictReportScope);
  const setup=await applyPropertiesTradingSetupRehearsalTx(tx,original,parentBefore.data.topology.enrolledCompanyIds,input.expectedProvisioningDigest,input.provisioningEvidence,input);
  await assertTransactionCompanyScope(tx,input.propertiesCompanyId);
  const provisioned=await loadPropertiesCutoverBaselineTx(tx,input,ids);
  const addedSuppliers=new Set(setup.relationships.map(p=>p.partnerSupplierId)),addedAccounts=new Set(setup.accountIds),addedPolicies=new Set(setup.relationships.map(p=>p.relationshipId));
  const d=provisioned.data.documents;
  const oldDocuments={...d,supplierMasters:d.supplierMasters.filter(s=>!addedSuppliers.has(s.id)),
    ledgerMasters:d.ledgerMasters.filter(a=>!addedAccounts.has(a.id)),policies:d.policies.filter(p=>!addedPolicies.has(p.id)),
    creditAccountIds:d.creditAccountIds.filter(id=>!addedAccounts.has(id))};
  if(auditDigest(original.data.documents)!==auditDigest(oldDocuments)||auditDigest(original.data.topology)!==auditDigest(provisioned.data.topology)||
     auditDigest(original.data.stockMovements)!==auditDigest(provisioned.data.stockMovements))
    throw new Error("Trading provisioning changed original evidence");
  assertHistoricalOtwControls(original.data.controls,provisioned.data.controls,[]);
  const parent={...input.parent,baselineDigest:provisioned.digest};
  // The new Hadi Properties supplier is an internal resale partner, not
  // another external creditor to transfer. Its zero balance is unchanged.
  const newInternal=setup.relationships.filter(p=>p.companyId===input.erpCompanyId).map(p=>({
    sourceSupplierId:p.partnerSupplierId,action:"hold" as const,targetSupplierId:null,evidence:"New zero-opening internal Properties resale partner from reviewed setup"
  }));
  const otw={...input.otw,baselineDigest:provisioned.digest,mappings:[...input.otw.mappings,...newInternal]};
  const parentPlan=preparePropertiesParentCutoverPlan(provisioned,parent),otwPlan=prepareHistoricalOtwPlan(provisioned,otw);
  if(parentPlan.data.heldReasons.length||otwPlan.data.groupHeldReasons.length||otwPlan.data.readyContainerIds.length!==otw.containerIds.length)
    throw new Error("Provisioned full-group plan still has accounting, identity or supplier holds: "+JSON.stringify({
      parent:parentPlan.data.heldReasons,group:otwPlan.data.groupHeldReasons,suppliers:otwPlan.data.heldSupplierIds,
      containers:otwPlan.data.rows.filter(r=>r.heldReasons.length).map(r=>({id:r.containerId,reasons:r.heldReasons}))}));
  const cutover=await applyPropertiesParentCutoverRehearsalTx(tx,provisioned,{parent,otw,expectedParentDigest:parentPlan.digest,expectedOtwDigest:otwPlan.digest},input,checks);
  // Run deferred constraints before reporting success; rolling back
  // without this could hide an error that would occur at real commit.
  await tx.execute(sql.raw("SET CONSTRAINTS ALL IMMEDIATE"));
  const reportAfter=await capturePropertiesConsolidationTx(tx,input.propertiesCompanyId,reportCompanyIds,input.asOf,strictReportScope);
  const independentConsolidation=assertPropertiesCutoverConsolidation(reportBefore,reportAfter,cutover.reportingWorkpaper,reportCompanyIds);
  if (input.expectedOriginalOtwDigest !== undefined &&
      (cutover.convertedContainers !== input.expectedContainerCount || cutover.otwSummary.landedTotal !== input.expectedLandedTotal)) {
    throw new Error("Actual transfer count or landed total differs from the explicitly approved test scope");
  }
  return {setup,cutover,independentConsolidation,originalBaselineDigest:original.digest,provisionedBaselineDigest:provisioned.digest};
}

export async function rehearsePropertiesParentCutoverWithProvisioning(input: ProvisionedCutoverInput, checks: CutoverChecks = {}) {
  if(process.env.NODE_ENV!=="test"||!hasRolePermission(input.role, "system.developer"))throw new Error("Dedicated account setup and parent switch are disposable Developer rehearsals only");
  return withPropertiesCutoverAuditScope(input,async ids=>{
    const result=await runPinnedPropertiesRehearsal(tx=>applyPropertiesCutoverWithProvisioningTx(tx,input,ids,checks));
    return {...result,rolledBack:true as const,productionActivationAuthorized:false as const};
  });
}
