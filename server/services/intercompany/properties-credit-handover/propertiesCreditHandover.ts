import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import {and,eq,inArray,or,sql} from "drizzle-orm";
import {companies,companySettings,intercompanyAccountLinks,intercompanyAuditEvents,ledgerAccounts,propertiesCutoverReportingPairs,propertiesPurchasingEnrollments,voucherEntries,vouchers} from "@shared/schema";
import {db,pool,type DbTransaction} from "../../../db";
import {pinnedDbClient,runWithPinnedDbClient} from "../../../lib/pinnedDbClient";
import {assertTransactionCompanyScope} from "../../security/transactionCompanyScope";
import {getPartyBalance} from "../../accounting/balances/ledgerBalanceEngine";
import {postErpVoucherTx} from "../../accounting/erp-voucher-posting/erpVoucherPosting";
import {companyBusinessDate} from "../../accounting/companyBusinessDate";
import {withPropertiesCutoverAuditScope,type AuditInput} from "../capture-cutover-baseline/capturePropertiesCutoverBaseline";
import {withAuthorizedTestCutoverWriter,assertTestCutoverDatabase,testCutoverTarget} from "../propertiesTestCutoverAuthority";
import {TradingImportError} from "../container-trading-workbook/containerTradingWorkbook";
import {auditDigest,exactAmount} from "../payment-core/cutoverAuditCore";
import {planPropertiesCreditHandover,type CreditBalance} from "./planPropertiesCreditHandover";
import {capturePropertiesConsolidationTx} from "../payment-core/propertiesCutoverPinnedReports";
import {signedPair} from "../payment-core/tradeRevisionMath";
import type {CreditHandoverMapping} from "../projectCreditPairs";

export const CREDIT_HANDOVER_CONFIRMATION="REUSE ORIGINAL CREDIT ACCOUNTS ON TEST";
const EVENT="properties-parent-credit-handover-committed";
const key=(p:number,f:number)=>"properties-parent-credit-handover:v1:"+p+":"+f;
type Mapping=CreditHandoverMapping&{name:string;legacyPairId:number;newPairId:number;retiredLinkIds:number[]};
async function prior(tx:DbTransaction,p:number,f:number){
  return (await tx.select().from(intercompanyAuditEvents).where(and(eq(intercompanyAuditEvents.eventKey,key(p,f)),eq(intercompanyAuditEvents.eventType,EVENT),eq(intercompanyAuditEvents.sourceCompanyId,p))).limit(1))[0]??null;
}
async function historyOf(tx:DbTransaction,companyId:number,accountId:number,exclude:number[]=[]){
  return tx.select({entry:voucherEntries,voucher:vouchers}).from(voucherEntries).innerJoin(vouchers,eq(voucherEntries.voucherId,vouchers.id))
    .where(and(eq(voucherEntries.ledgerAccountId,accountId),eq(vouchers.companyId,companyId),
      exclude.length?sql`${vouchers.id} NOT IN (${sql.join(exclude.map(id=>sql`${id}`),sql`,`)})`:undefined)).orderBy(voucherEntries.id);
}
async function prepare(tx:DbTransaction,input:AuditInput,authorized:number[],lock:boolean){
  const p=input.propertiesCompanyId,f=input.erpCompanyId;
  await assertTransactionCompanyScope(tx,p);
  const actual=await tx.execute<{db:string}>(sql`SELECT current_database() AS db`);
  const database=assertTestCutoverDatabase(actual.rows[0]?.db??"");
  if(await prior(tx,p,f))throw new TradingImportError(409,"Credit handover already committed");
  const [cutover]=await tx.select().from(intercompanyAuditEvents).where(and(eq(intercompanyAuditEvents.eventKey,"properties-isolated-test-cutover:v1:"+f),eq(intercompanyAuditEvents.sourceCompanyId,p),eq(intercompanyAuditEvents.eventType,"properties-isolated-test-cutover-committed"))).limit(1);
  const payload=cutover?.payload as {committed?:boolean;database?:string;productionActivationAuthorized?:boolean}|undefined;
  if(!cutover||payload?.committed!==true||payload.database!==database||payload.productionActivationAuthorized!==false)throw new Error("Verified committed test cutover required");
  const day=await companyBusinessDate(p,tx);
  if(input.asOf!==day)throw new TradingImportError(409,"Choose today's Properties business date before reviewing");
  const eQuery=tx.select().from(propertiesPurchasingEnrollments).where(eq(propertiesPurchasingEnrollments.propertiesCompanyId,p)).orderBy(propertiesPurchasingEnrollments.erpCompanyId);
  const enrollments=await(lock?eQuery.for("update"):eQuery);
  const ids=[p,...enrollments.map(e=>e.erpCompanyId)].sort((a,b)=>a-b);
  if(!enrollments.length||ids.some(id=>!authorized.includes(id)))throw new Error("Complete enrolled company scope required");
  const root=enrollments.find(e=>e.erpCompanyId===f);
  if(!root||root.formerParentCompanyId!==null)throw new Error("Original parent enrollment mismatch");
  const topology=await tx.select().from(companies).where(inArray(companies.id,ids));
  if(topology.length!==ids.length||topology.some(c=>!c.active||c.id!==p&&c.parentCompanyId!==p))throw new Error("Enrolled parent topology changed");
  const pairs=await tx.select().from(propertiesCutoverReportingPairs).where(inArray(propertiesCutoverReportingPairs.erpCompanyId,enrollments.map(e=>e.erpCompanyId)));
  const clearing=pairs.find(x=>x.erpCompanyId===f&&x.pairKind==="migration-clearing"&&x.leftCompanyId===p&&x.rightCompanyId===f);
  if(!clearing?.rightLedgerAccountId)throw new Error("Reviewed original migration clearing pair missing");
  const balances:CreditBalance[]=[],historyDigests:{companyId:number;accountId:number;digest:string;entryCount:number}[]=[];
  const owners=new Map<number,number>();
  const balance=async(companyId:number,id:number)=>{
    if(owners.has(id))throw new Error("Duplicate handover account identity");
    owners.set(id,companyId);await assertTransactionCompanyScope(tx,companyId);
    const q=tx.select().from(ledgerAccounts).where(and(eq(ledgerAccounts.id,id),eq(ledgerAccounts.companyId,companyId)));
    const [account]=await(lock?q.for("update"):q);
    if(!account||!account.active||account.deletedAt)throw new Error(`Original active account unavailable: ${id}`);
    const all=await getPartyBalance(tx,{companyId,kind:"ledger",id});
    const dated=await getPartyBalance(tx,{companyId,kind:"ledger",id,asOf:day});
    if(!all||!dated||all.openingSideAssumed||!exactAmount(all.closing).eq(all.historicalBaseClosing)||!exactAmount(all.closing).eq(dated.closing))throw new Error(`Unresolved FX, opening or future-dated balance for #${id}`);
    const history=await historyOf(tx,companyId,id);
    historyDigests.push({companyId,accountId:id,digest:auditDigest(history),entryCount:history.length});
    const row={companyId,accountId:id,signedClosing:exactAmount(all.closing).toFixed(2),unused:history.length===0&&exactAmount(all.masterOpening).isZero()};
    balances.push(row);return row;
  };
  const mappings:Mapping[]=[],linkSnapshots:unknown[]=[];
  for(const e of enrollments){
    await assertTransactionCompanyScope(tx,e.erpCompanyId);
    const [settings]=await tx.select().from(companySettings).where(eq(companySettings.companyId,e.erpCompanyId));
    if(settings?.parentCreditAccountId!==e.newChildCreditAccountId)throw new Error(`Current child credit setting changed: ${e.erpCompanyId}`);
    const b=await balance(e.erpCompanyId,e.newChildCreditAccountId),r=await balance(p,e.newParentReceivableAccountId);
    if(e.erpCompanyId===f){if(!exactAmount(b.signedClosing).plus(r.signedClosing).isZero())throw new Error("Former parent new credit pair does not reconcile");continue;}
    if(e.formerParentCompanyId!==f||e.formerChildCreditAccountId===null||e.formerParentReceivableAccountId===null)throw new Error("Missing former credit pair");
    await balance(e.erpCompanyId,e.formerChildCreditAccountId);
    await balance(f,e.formerParentReceivableAccountId);
    const legacy=pairs.find(x=>x.erpCompanyId===e.erpCompanyId&&x.pairKind==="legacy-credit");
    const next=pairs.find(x=>x.erpCompanyId===e.erpCompanyId&&x.pairKind==="new-credit");
    if(!legacy||!next||legacy.leftCompanyId!==f||legacy.leftLedgerAccountId!==e.formerParentReceivableAccountId||legacy.rightLedgerAccountId!==e.formerChildCreditAccountId||
       next.leftCompanyId!==p||next.leftLedgerAccountId!==e.newParentReceivableAccountId||next.rightLedgerAccountId!==e.newChildCreditAccountId)throw new Error("Original reporting pair mismatch");
    const accountIds=[e.formerChildCreditAccountId,e.formerParentReceivableAccountId,e.newChildCreditAccountId,e.newParentReceivableAccountId];
    const q=tx.select().from(intercompanyAccountLinks).where(or(inArray(intercompanyAccountLinks.sourceLedgerAccountId,accountIds),inArray(intercompanyAccountLinks.destLedgerAccountId,accountIds))).orderBy(intercompanyAccountLinks.id);
    const links=await(lock?q.for("update"):q);
    const matches=(l:typeof links[number],a:number,ai:number,b:number,bi:number)=>
      (l.sourceCompanyId===a&&l.sourceLedgerAccountId===ai&&l.destCompanyId===b&&l.destLedgerAccountId===bi)||(l.destCompanyId===a&&l.destLedgerAccountId===ai&&l.sourceCompanyId===b&&l.sourceLedgerAccountId===bi);
    const active=links.filter(l=>l.active);
    const oldLink=(l:typeof links[number])=>matches(l,f,e.formerParentReceivableAccountId!,e.erpCompanyId,e.formerChildCreditAccountId!);
    const newLink=(l:typeof links[number])=>matches(l,p,e.newParentReceivableAccountId,e.erpCompanyId,e.newChildCreditAccountId);
    if(!active.some(oldLink)||!active.some(newLink)||active.some(l=>!oldLink(l)&&!newLink(l)))throw new Error(`Unresolved credit account link for ${e.erpCompanyId}`);
    linkSnapshots.push(...links);
    mappings.push({companyId:e.erpCompanyId,name:topology.find(c=>c.id===e.erpCompanyId)!.name,formerParentId:f,propertiesId:p,
      originalChildAccountId:e.formerChildCreditAccountId,formerReceivableId:e.formerParentReceivableAccountId,unusedChildAccountId:e.newChildCreditAccountId,
      propertiesReceivableId:e.newParentReceivableAccountId,effectiveDate:day,legacyPairId:legacy.id,newPairId:next.id,retiredLinkIds:active.map(l=>l.id)});
  }
  const left=await balance(p,clearing.leftLedgerAccountId),right=await balance(f,clearing.rightLedgerAccountId);
  if(!exactAmount(left.signedClosing).plus(right.signedClosing).isZero())throw new Error("Original migration clearing pair does not reconcile");
  const plan=planPropertiesCreditHandover({formerParentId:f,propertiesId:p,enrollments,balances});
  const data={database,cutoverEventId:cutover.id,asOf:day,formerParentId:f,propertiesId:p,companyIds:ids,plan,mappings,
    clearing:{propertiesId:left.accountId,formerId:right.accountId,propertiesBalance:left.signedClosing,formerBalance:right.signedClosing,pairId:clearing.id},
    historyDigests,linkDigest:auditDigest(linkSnapshots),balances};
  await assertTransactionCompanyScope(tx,p);
  return {data,digest:auditDigest(data),postingAuthorized:false as const};
}

export async function previewPropertiesCreditHandover(input:AuditInput){
  if(!testCutoverTarget())throw new TradingImportError(403,"Isolated test credit handover is disabled");
  return withPropertiesCutoverAuditScope(input,ids=>db.transaction(async tx=>{
    await tx.execute(sql`SELECT set_config('app.authorized_company_ids',${ids.join(",")},true)`);
    const actual=await tx.execute<{db:string}>(sql`SELECT current_database() AS db`);
    assertTestCutoverDatabase(actual.rows[0]?.db??"");
    const existing=await prior(tx,input.propertiesCompanyId,input.erpCompanyId);
    return existing?{committed:true as const,result:existing}:{committed:false as const,preview:await prepare(tx,input,ids,false)};
  },{isolationLevel:"repeatable read",accessMode:"read only"}));
}
type CommitInput=AuditInput&{expectedDigest:string;backupReference:string;confirmation:string};

async function apply(tx:DbTransaction,input:CommitInput,ids:number[],username:string,database:string){
  const previous=await prior(tx,input.propertiesCompanyId,input.erpCompanyId);
  if(previous){
    if((previous.payload as {reviewDigest?:string}).reviewDigest!==input.expectedDigest)throw new Error("Credit handover already committed with different approval");
    return previous;
  }
  const {data:d,digest}=await prepare(tx,input,ids,true);
  if(digest!==input.expectedDigest||d.plan.held)throw new TradingImportError(409,"Credit balances or reviewed evidence changed; preview again");
  const before=await capturePropertiesConsolidationTx(tx,d.propertiesId,d.companyIds,d.asOf);
  const postedVoucherIds:number[]=[],rows:Array<Mapping&{carryBalance:string;postedVoucherIds:number[];effectiveLinkId:number}>=[];
  const check=async(companyId:number,accountId:number,expected:string)=>{
    await assertTransactionCompanyScope(tx,companyId);
    const b=await getPartyBalance(tx,{companyId,kind:"ledger",id:accountId});
    if(!b||!exactAmount(b.closing).eq(expected)||!exactAmount(b.historicalBaseClosing).eq(expected))throw new Error(`Credit handover balance mismatch: ${accountId}`);
  };
  for(const m of d.mappings){
    const row=d.plan.rows.find(r=>r.companyId===m.companyId)!;
    const amount=exactAmount(row.carryBalance),posted:number[]=[];
    const post=async(companyId:number,type:string,lines:ReturnType<typeof signedPair>)=>{
      await assertTransactionCompanyScope(tx,companyId);
      const v=await postErpVoucherTx(tx,{companyId,voucherType:"Journal",voucherDate:d.asOf,currency:"USD",sourceModule:"INTERCOMPANY_CONTAINER",source:{type,id:m.companyId},
        description:"Properties parent credit handover — "+m.name+" / original account #"+m.formerReceivableId,actor:{userId:input.userId,username,reason:"Approved original parent credit handover"},lines});
      if(v.replayed)throw new Error("Credit handover voucher already exists");
      posted.push(v.voucher.id);postedVoucherIds.push(v.voucher.id);
    };
    if(!amount.isZero()){
      await post(d.formerParentId,"properties-parent-credit-out",signedPair({ledgerAccountId:d.clearing.formerId},{ledgerAccountId:m.formerReceivableId},amount,"Release original receivable"));
      await post(d.propertiesId,"properties-parent-credit-in",signedPair({ledgerAccountId:m.propertiesReceivableId},{ledgerAccountId:d.clearing.propertiesId},amount,"Carry original receivable to Properties"));
    }
    await check(d.formerParentId,m.formerReceivableId,"0.00");
    await check(d.propertiesId,m.propertiesReceivableId,row.carryBalance);
    await check(m.companyId,m.originalChildAccountId,amount.negated().toFixed(2));
    await check(m.companyId,m.unusedChildAccountId,"0.00");
    await assertTransactionCompanyScope(tx,d.propertiesId);
    await tx.update(intercompanyAccountLinks).set({active:false}).where(inArray(intercompanyAccountLinks.id,m.retiredLinkIds));
    const [link]=await tx.insert(intercompanyAccountLinks).values({sourceCompanyId:d.propertiesId,sourceLedgerAccountId:m.propertiesReceivableId,destCompanyId:m.companyId,destLedgerAccountId:m.originalChildAccountId,active:true,label:"Properties original credit continuity"}).returning();
    if(!link)throw new Error("Effective credit link was not created");
    rows.push({...m,carryBalance:row.carryBalance,postedVoucherIds:posted,effectiveLinkId:link.id});
  }
  const total=exactAmount(d.plan.signedTransferTotal);
  await check(d.formerParentId,d.clearing.formerId,exactAmount(d.clearing.formerBalance).plus(total).toFixed(2));
  await check(d.propertiesId,d.clearing.propertiesId,exactAmount(d.clearing.propertiesBalance).minus(total).toFixed(2));
  for(const h of d.historyDigests){
    await assertTransactionCompanyScope(tx,h.companyId);
    if(auditDigest(await historyOf(tx,h.companyId,h.accountId,postedVoucherIds))!==h.digest)throw new Error(`Original statement history changed: ${h.accountId}`);
  }
  await assertTransactionCompanyScope(tx,d.propertiesId);
  const payload={version:1,committed:true,database,productionActivationAuthorized:false,cutoverEventId:d.cutoverEventId,formerParentId:d.formerParentId,propertiesId:d.propertiesId,effectiveDate:d.asOf,reviewDigest:digest,
    rows,clearing:d.clearing,postedVoucherIds,signedTransferTotal:d.plan.signedTransferTotal,backupReference:input.backupReference.trim(),historyDigests:d.historyDigests};
  const [event]=await tx.insert(intercompanyAuditEvents).values({eventKey:key(d.propertiesId,d.formerParentId),eventType:EVENT,sourceCompanyId:d.propertiesId,actorUserId:input.userId,sourceReference:String(d.formerParentId),payload}).returning();
  for(const m of rows){
    await assertTransactionCompanyScope(tx,m.companyId);
    const [updated]=await tx.update(companySettings).set({parentCreditAccountId:m.originalChildAccountId,updatedAt:new Date()}).where(and(eq(companySettings.companyId,m.companyId),eq(companySettings.parentCreditAccountId,m.unusedChildAccountId))).returning();
    if(!updated)throw new Error("Child credit setting changed before handover");
  }
  await tx.execute(sql.raw("SET CONSTRAINTS ALL IMMEDIATE"));
  const after=await capturePropertiesConsolidationTx(tx,d.propertiesId,d.companyIds,d.asOf);
  for(const k of ["grossUnbalancedUsd","adjustedUnbalancedUsd","equityUsd","periodResultBeforeInternalSalesEliminationUsd"] as const)
    if(!exactAmount(before.totals[k]).eq(after.totals[k]))throw new Error(`Consolidated ${k} changed during credit handover`);
  if(!exactAmount(before.totals.assetsUsd).minus(before.totals.liabilitiesUsd).eq(exactAmount(after.totals.assetsUsd).minus(after.totals.liabilitiesUsd))||
    !before.certification.historicalFxResolved||!after.certification.historicalFxResolved||before.certification.unknownBalanceRows!==after.certification.unknownBalanceRows||
    !exactAmount(before.certification.unknownAmountUsd).eq(after.certification.unknownAmountUsd))throw new Error("Consolidated net assets or financial readiness changed");
  for(const m of rows){
    const expected=[[m.newPairId,"new-credit",exactAmount(m.carryBalance).abs().toFixed(2)],[m.legacyPairId,"retired-credit","0.00"]] as const;
    for(const [id,kind,balance] of expected){
      const pair=after.pairs.find(x=>x.exactPairKey==="properties-cutover:"+id);
      if(!pair||pair.exactPairKind!==kind||pair.status!=="matched"||pair.reason!==null||!exactAmount(pair.differenceUsd).isZero()||!exactAmount(pair.appliedUsd).eq(balance))
        throw new Error(`Independent effective credit pair did not reconcile: ${id}`);
    }
  }
  await assertTransactionCompanyScope(tx,d.propertiesId);
  await tx.insert(intercompanyAuditEvents).values({eventKey:key(d.propertiesId,d.formerParentId)+":reconciled",eventType:"properties-parent-credit-handover-reconciled",sourceCompanyId:d.propertiesId,actorUserId:input.userId,sourceReference:String(event.id),payload:{eventId:event.id,passed:true,beforeTotals:before.totals,afterTotals:after.totals}});
  return event;
}
export async function commitPropertiesCreditHandover(input:CommitInput){
  if(!testCutoverTarget()||!hasRolePermission(input.role, "system.developer")||pinnedDbClient()||input.confirmation!==CREDIT_HANDOVER_CONFIRMATION||input.backupReference.trim().length<8)
    throw new TradingImportError(403,"Verified isolated-test backup and explicit credit handover approval required");
  return withPropertiesCutoverAuditScope(input,async ids=>{
    const client=await pool.connect();let committed=false;
    try{
      await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
      await client.query("SET LOCAL lock_timeout='15s'");
      await client.query("SELECT pg_advisory_xact_lock(hashtext('properties-parent-cutover'))");
      const result=await runWithPinnedDbClient(client,()=>db.transaction(async tx=>{
        await tx.execute(sql`SELECT set_config('app.authorized_company_ids',${ids.join(",")},true)`);
        await assertTransactionCompanyScope(tx,input.propertiesCompanyId);
        return withAuthorizedTestCutoverWriter(tx,{userId:input.userId,username:"",role:input.role},(username,database)=>apply(tx,input,ids,username,database));
      }));
      const commit=await client.query("COMMIT");if(commit.command!=="COMMIT")throw new Error("Credit handover COMMIT not confirmed");
      committed=true;return {committed:true as const,result};
    }finally{if(!committed){try{await client.query("ROLLBACK")}finally{client.release(true)}}else client.release();}
  });
}
