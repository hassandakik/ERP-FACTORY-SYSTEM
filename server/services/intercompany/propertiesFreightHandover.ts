import {and,eq,inArray,sql} from "drizzle-orm";
import {intercompanyAuditEvents,ledgerAccounts,propertiesPurchasingEnrollments,propertiesCutoverReportingPairs,vouchers,voucherEntries} from "@shared/schema";
import type {DbTransaction} from "../../db";
import {assertTransactionCompanyScope} from "../security/transactionCompanyScope";
import {getPartyBalance} from "../accounting/balances/ledgerBalanceEngine";
import {companyBusinessDate} from "../accounting/companyBusinessDate";
import {postErpVoucherTx} from "../accounting/erp-voucher-posting/erpVoucherPosting";
import {auditDigest,exactAmount} from "./payment-core/cutoverAuditCore";
import {assertTestCutoverDatabase,withAuthorizedTestCutoverWriter} from "./propertiesTestCutoverAuthority";
import {signedPair} from "./payment-core/tradeRevisionMath";
import {originalFreightIdentity,FREIGHT_HANDOVER_EVENT,freightHandoverKey} from "./historicalFreightAccount";
import {IMPORT_LOCK} from "./tradeSyncLoadTradeTx";

type Pair={formerParentId:number;propertiesId:number;accountIds:number[]};
type Actor={userId:string;username:string;role:string};
const creditTypes=new Set(["Liability","Current Liability"]);

/** Recognize protected freight accounts from the committed conversion, not a
 * supplier code/name. Return null for an unrelated ordinary account migration.
 * The actual old account remains a historical statement, never a moved master.
 */
export async function previewPropertiesFreightHandoverTx(tx:DbTransaction,input:Pair){
  if(!input.accountIds.length)return null;
  const rows=await tx.execute<{eventId:number;tradeId:number;containerId:number;sourceCompanyId:number;payload:unknown}>(sql`
    SELECT e.id AS "eventId", t.id AS "tradeId",t.physical_container_id AS "containerId",
      e.source_company_id AS "sourceCompanyId",e.payload
    FROM public.intercompany_audit_events e
    JOIN public.intercompany_trades t ON t.id::text=e.source_reference AND t.source_company_id=e.source_company_id
    WHERE e.event_type='properties-historical-otw-converted'
      AND e.payload#>>'{manifest,originalPo,freightPaidBy}'='parent'
      AND e.payload#>>'{manifest,periodicEvidence,freightAccountId}' IN (${sql.join(input.accountIds.map(id=>sql`${String(id)}`),sql`,`)})
    ORDER BY t.id`);
  if(!rows.rows.length)return null;
  if(input.accountIds.length!==1)throw new Error("Migrate a verified historical freight creditor separately from ordinary accounts");
  const accountId=input.accountIds[0];
  const uses=rows.rows.map(row=>{
    const f=originalFreightIdentity(row.payload,row.tradeId,row.containerId);
    if(f.payer!=="parent"||f.originalAccountId!==accountId||f.originalOwnerId!==input.formerParentId||row.sourceCompanyId!==input.propertiesId)
      throw new Error("Historical freight creditor belongs to its original parent-to-Properties migration only");
    return {tradeId:row.tradeId,containerId:row.containerId,manifestDigest:f.manifestDigest,originalFreight:f.originalFreight,eventId:row.eventId};
  });
  const [commit]=await tx.select().from(intercompanyAuditEvents).where(and(eq(intercompanyAuditEvents.eventKey,"properties-isolated-test-cutover:v1:"+input.formerParentId),
    eq(intercompanyAuditEvents.eventType,"properties-isolated-test-cutover-committed"),eq(intercompanyAuditEvents.sourceCompanyId,input.propertiesId))).limit(1);
  const actual=await tx.execute<{db:string}>(sql`SELECT current_database() AS db`);
  const database=assertTestCutoverDatabase(actual.rows[0]?.db??"");
  const payload=commit?.payload as {committed?:boolean;database?:string;productionActivationAuthorized?:boolean;otwSummary?:{containers?:{tradeId:number;containerId:number;manifestDigest:string}[]}}|undefined;
  if(!commit||payload?.committed!==true||payload.database!==database||payload.productionActivationAuthorized!==false||
    uses.some(u=>!payload.otwSummary?.containers?.some(c=>c.tradeId===u.tradeId&&c.containerId===u.containerId&&c.manifestDigest===u.manifestDigest)))
    throw new Error("A committed isolated-test group transfer with exact freight provenance is required");
  const [enrollment]=await tx.select().from(propertiesPurchasingEnrollments).where(and(eq(propertiesPurchasingEnrollments.erpCompanyId,input.formerParentId),eq(propertiesPurchasingEnrollments.propertiesCompanyId,input.propertiesId))).limit(1);
  if(!enrollment||enrollment.formerParentCompanyId!==null)throw new Error("The former global parent enrollment does not match");
  const [pair]=await tx.select().from(propertiesCutoverReportingPairs).where(and(eq(propertiesCutoverReportingPairs.erpCompanyId,input.formerParentId),
    eq(propertiesCutoverReportingPairs.pairKind,"migration-clearing"),eq(propertiesCutoverReportingPairs.leftCompanyId,input.propertiesId),eq(propertiesCutoverReportingPairs.rightCompanyId,input.formerParentId))).limit(1);
  if(!pair?.rightLedgerAccountId)throw new Error("Verified original migration clearing pair missing");
  const [old]=await tx.select().from(ledgerAccounts).where(and(eq(ledgerAccounts.id,accountId),eq(ledgerAccounts.companyId,input.formerParentId))).for("update");
  verifyOriginalAccount(old);
  const existing=await tx.select({id:intercompanyAuditEvents.id}).from(intercompanyAuditEvents).where(eq(intercompanyAuditEvents.eventKey,freightHandoverKey(input.propertiesId,accountId))).limit(1);
  if(existing.length)throw new Error("This historical freight creditor was already handed over; do not migrate it again");
  const conflict=await tx.select({id:ledgerAccounts.id}).from(ledgerAccounts).where(and(eq(ledgerAccounts.companyId,input.propertiesId),eq(ledgerAccounts.code,old.code))).limit(1);
  if(conflict.length)throw new Error("Properties already has this account code; review the identity instead of merging");
  const controls=await tx.execute<{held:boolean}>(sql`SELECT EXISTS(
    SELECT 1 FROM public.intercompany_account_links l WHERE l.active AND ${accountId} IN(l.source_ledger_account_id,l.dest_ledger_account_id)
    UNION ALL SELECT 1 FROM public.properties_cutover_reporting_pairs p WHERE ${accountId} IN(p.left_ledger_account_id,p.right_ledger_account_id)
    UNION ALL SELECT 1 FROM public.company_settings s WHERE s.parent_credit_account_id=${accountId}
    UNION ALL SELECT 1 FROM public.ledger_accounts a WHERE a.parent_id=${accountId} AND a.deleted_at IS NULL
    UNION ALL SELECT 1 FROM public.customers c WHERE c.ledger_account_id=${accountId}
    UNION ALL SELECT 1 FROM public.bank_accounts b WHERE b.linked_ledger_id=${accountId}
    UNION ALL SELECT 1 FROM public.user_company_roles r WHERE r.cash_account_id=${accountId}
    UNION ALL SELECT 1 FROM public.user_location_cash_accounts r WHERE r.cash_account_id=${accountId}
    UNION ALL SELECT 1 FROM public.purchase_orders p JOIN public.containers c ON c.id=p.container_id
       WHERE p.freight_parent_account_id=${accountId} AND c.status='OTW' AND c.offload_date IS NULL AND c.deleted_at IS NULL
  ) AS held`);
  if(controls.rows[0]?.held!==false)throw new Error("Freight account has another live control or unconverted OTW reference; review separately");
  const day=await companyBusinessDate(input.propertiesId,tx);
  const balance=await getPartyBalance(tx,{companyId:input.formerParentId,kind:"ledger",id:accountId});
  const dated=await getPartyBalance(tx,{companyId:input.formerParentId,kind:"ledger",id:accountId,asOf:day});
  verifyClosingEvidence(balance,dated);
  const history=await tx.select({entry:voucherEntries,voucher:vouchers}).from(voucherEntries).innerJoin(vouchers,eq(voucherEntries.voucherId,vouchers.id))
    .where(and(eq(voucherEntries.ledgerAccountId,accountId),eq(vouchers.companyId,input.formerParentId))).orderBy(voucherEntries.id);
  const left=await getPartyBalance(tx,{companyId:input.propertiesId,kind:"ledger",id:pair.leftLedgerAccountId});
  const right=await getPartyBalance(tx,{companyId:input.formerParentId,kind:"ledger",id:pair.rightLedgerAccountId});
  if(!left||!right||!exactAmount(left.closing).plus(right.closing).isZero())throw new Error("Original Properties/Hadi migration clearing pair does not reconcile");
  const data={version:1 as const,formerParentId:input.formerParentId,propertiesId:input.propertiesId,originalAccountId:accountId,
    originalCode:old.code,originalName:old.name,accountType:old.accountType,subType:old.subType,cutoverEventId:commit.id,
    signedBalance:exactAmount(balance.closing).toFixed(2),asOf:day,tradeIds:uses.map(u=>u.tradeId),uses,
    originalFreightTotal:uses.reduce((sum,u)=>sum.plus(exactAmount(u.originalFreight)),exactAmount("0")).toFixed(2),
    originalVoucherIds:[...new Set(history.map(x=>x.voucher.id))].sort((a,b)=>a-b),historyEntryCount:history.length,historyDigest:auditDigest(history),
    formerClearingId:pair.rightLedgerAccountId,propertiesClearingId:pair.leftLedgerAccountId,formerClearingBalance:right.closing,propertiesClearingBalance:left.closing,
    preservesOriginalStatements:true as const};
  return {data,digest:auditDigest(data),postingAuthorized:false as const};
}

export async function executePropertiesFreightHandoverTx(tx:DbTransaction,input:Pair&{expectedDigest:string},actor:Actor){
  return withAuthorizedTestCutoverWriter(tx,actor,async(username)=>{
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${IMPORT_LOCK},${input.propertiesId})`);
    const preview=await previewPropertiesFreightHandoverTx(tx,input);
    if(!preview||preview.digest!==input.expectedDigest)throw new Error("Freight account evidence changed; preview the exact balance again");
    const d=preview.data;
    await assertTransactionCompanyScope(tx,d.propertiesId);
    const [successor]=await tx.insert(ledgerAccounts).values({companyId:d.propertiesId,code:d.originalCode,name:d.originalName,
      accountType:d.accountType,subType:d.subType,active:true,openingBalance:"0.00",openingBalanceSide:"Cr"}).returning();
    if(!successor)throw new Error("Properties freight successor could not be created");
    const postedVoucherIds:number[]=[];
    const amount=exactAmount(d.signedBalance);
    const post=async(companyId:number,type:string,lines:ReturnType<typeof signedPair>)=>{
      const v=await postErpVoucherTx(tx,{companyId,voucherType:"Journal",voucherDate:d.asOf,currency:"USD",sourceModule:"INTERCOMPANY_CONTAINER",
        source:{type,id:d.originalAccountId},description:"Freight account handover: "+d.originalCode+" (original #"+d.originalAccountId+")",
        actor:{userId:actor.userId,username,reason:"Reviewed freight balance handover; original vouchers preserved"},lines});
      if(v.replayed)throw new Error("Freight handover journal already exists");
      postedVoucherIds.push(v.voucher.id);
    };
    if(!amount.isZero()){
      await post(d.formerParentId,"properties-freight-handover-out",signedPair({ledgerAccountId:d.formerClearingId},{ledgerAccountId:d.originalAccountId},amount,"Transfer actual original freight closing"));
      await post(d.propertiesId,"properties-freight-handover-in",signedPair({ledgerAccountId:successor.id},{ledgerAccountId:d.propertiesClearingId},amount,"Carry actual freight closing to Properties"));
    }
    const check=async(companyId:number,id:number,expected:string)=>{
      const b=await getPartyBalance(tx,{companyId,kind:"ledger",id});
      if(!b||!exactAmount(b.closing).eq(expected)||!exactAmount(b.historicalBaseClosing).eq(expected))throw new Error("Freight handover balance check failed for account #"+id);
    };
    await check(d.formerParentId,d.originalAccountId,"0.00");
    await check(d.propertiesId,successor.id,d.signedBalance);
    await check(d.formerParentId,d.formerClearingId,exactAmount(d.formerClearingBalance).plus(amount).toFixed(2));
    await check(d.propertiesId,d.propertiesClearingId,exactAmount(d.propertiesClearingBalance).minus(amount).toFixed(2));
    const history=d.originalVoucherIds.length?await tx.select({entry:voucherEntries,voucher:vouchers}).from(voucherEntries).innerJoin(vouchers,eq(voucherEntries.voucherId,vouchers.id))
      .where(and(eq(voucherEntries.ledgerAccountId,d.originalAccountId),eq(vouchers.companyId,d.formerParentId),inArray(vouchers.id,d.originalVoucherIds))).orderBy(voucherEntries.id):[];
    if(auditDigest(history)!==d.historyDigest)throw new Error("Original freight statement evidence changed");
    // Original statement is retained at zero, with its owner/ID intact. New
    // postings use the successor; active old controls were rejected above.
    await assertTransactionCompanyScope(tx,d.formerParentId);
    await tx.update(ledgerAccounts).set({active:false}).where(and(eq(ledgerAccounts.id,d.originalAccountId),eq(ledgerAccounts.companyId,d.formerParentId)));
    await assertTransactionCompanyScope(tx,d.propertiesId);
    const [event]=await tx.insert(intercompanyAuditEvents).values({eventKey:freightHandoverKey(d.propertiesId,d.originalAccountId),
      eventType:FREIGHT_HANDOVER_EVENT,sourceCompanyId:d.propertiesId,actorUserId:actor.userId,sourceReference:String(d.originalAccountId),
      payload:{...d,successorAccountId:successor.id,postedVoucherIds,effectiveDate:d.asOf,reviewDigest:preview.digest,originalVoucherOwnershipPreserved:true}}).returning();
    for(const tradeId of d.tradeIds){
      const result=await tx.execute<{ok:boolean}>(sql`SELECT public.properties_freight_handover_ok(${event.id},${tradeId},${successor.id}) AS ok`);
      if(result.rows[0]?.ok!==true)throw new Error("Freight handover did not bind to every original trade");
    }
    return {success:true,freightHandover:true,auditEventId:event.id,sourceCompanyId:d.formerParentId,srcCompanyId:d.formerParentId,destCompanyId:d.propertiesId,
      originalAccountId:d.originalAccountId,successorAccountId:successor.id,signedBalance:d.signedBalance,tradeIds:d.tradeIds,
      totalEntries:0,movedVoucherIds:[],movedVoucherCount:0,sharedVoucherCount:0,
      accounts:[{accountId:successor.id,accountName:d.originalName,originalCode:d.originalCode,finalCode:d.originalCode,entryCount:0,wasRenamed:false}]};
  });
}

type FreightBalance = Awaited<ReturnType<typeof getPartyBalance>>;
function verifyClosingEvidence(balance:FreightBalance,dated:FreightBalance): asserts balance is NonNullable<FreightBalance> {
  if(!balance||!dated||balance.openingSideAssumed||!exactAmount(balance.closing).eq(balance.historicalBaseClosing)||!exactAmount(balance.closing).eq(dated.closing))
    throw new Error("Original freight account has unresolved currency, opening or future-dated balance evidence");

}
function verifyOriginalAccount(old: typeof ledgerAccounts.$inferSelect | undefined): asserts old is typeof ledgerAccounts.$inferSelect {
  if(!old||old.deletedAt||!old.active||!creditTypes.has(old.accountType))throw new Error("Original active freight liability account is unavailable");
}
