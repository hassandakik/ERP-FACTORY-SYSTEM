import { cutoverWriterIsRehearsal } from "../propertiesTestCutoverAuthority";
import { and,eq,inArray,sql } from "drizzle-orm";
import { ledgerAccounts,intercompanyRelationshipPolicies,intercompanyAuditEvents } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import type { DbTransaction } from "../../../db";
import { createSupplierTx } from "../../../routes/suppliers/supplierServiceHelpers";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { auditDigest } from "./cutoverAuditCore";
import type { CutoverBaseline } from "./supplierTransferPlan";
import type { CutoverActor } from "./applySupplierTransferRehearsalTx";
import { planDedicatedPropertiesTradingSetup,type TradingLedgerSpec } from "./propertiesTradingSetupPlan";

export function preparePropertiesTradingSetup(baseline:CutoverBaseline,destinations:readonly number[]){
  if(auditDigest(baseline.data)!==baseline.digest)throw new Error("Original provisioning baseline integrity failed");
  const d=baseline.data;
  const plan=planDedicatedPropertiesTradingSetup({propertiesId:d.propertiesCompanyId,destinationIds:destinations,
    companies:d.topology,ledgerMasters:d.documents.ledgerMasters,supplierMasters:d.documents.supplierMasters,policies:d.documents.policies});
  const data={version:"properties-trading-setup-v1",baselineDigest:baseline.digest,asOf:d.asOf,...plan};
  return {digest:auditDigest(data),data};
}

/** Creates dedicated zero-opening masters in the caller's disposable transaction.
 * There is no HTTP writer, no mutation of an existing policy, and no finance
 * permission grant. The combined outer rehearsal always rolls this back. */
export async function applyPropertiesTradingSetupRehearsalTx(tx:DbTransaction,baseline:CutoverBaseline,destinationIds:readonly number[],
  expectedDigest:string,evidence:string,actor:CutoverActor){
  const rehearsalOnly = cutoverWriterIsRehearsal(tx, actor);
  if(typeof evidence!=="string"||evidence.trim().length<8||evidence.length>2000)throw new Error("Explicit dedicated-account setup review required");
  const plan=preparePropertiesTradingSetup(baseline,destinationIds);
  if(plan.digest!==expectedDigest||plan.data.heldReasons.length)throw new Error("Dedicated trading setup is stale or held");
  const {propertiesId,common,pairs,ledgers}=plan.data;
  const ids=[propertiesId,...destinationIds];
  const accountRows=await tx.select({id:ledgerAccounts.id,companyId:ledgerAccounts.companyId,code:ledgerAccounts.code,name:ledgerAccounts.name}).from(ledgerAccounts).where(inArray(ledgerAccounts.companyId,ids)).for("update");
  const supplierRows=await tx.select({id:companyScopedSuppliers.id,companyId:companyScopedSuppliers.companyId,code:companyScopedSuppliers.code,name:companyScopedSuppliers.legalName,deleted:sql<boolean>`${companyScopedSuppliers.deletedAt} IS NOT NULL`}).from(companyScopedSuppliers).where(inArray(companyScopedSuppliers.companyId,destinationIds)).for("update");
  const policies=await tx.select().from(intercompanyRelationshipPolicies).where(and(eq(intercompanyRelationshipPolicies.sourceCompanyId,propertiesId),inArray(intercompanyRelationshipPolicies.destinationCompanyId,destinationIds))).for("update");
  const fresh=planDedicatedPropertiesTradingSetup({propertiesId,destinationIds,companies:baseline.data.topology,ledgerMasters:accountRows,supplierMasters:supplierRows,policies});
  if(fresh.heldReasons.length)throw new Error("Trading master identities changed during setup");
  const key=(a:TradingLedgerSpec)=>a.companyId+":"+a.code;
  const accountIds=new Map<string,number>();
  for(const a of ledgers){
    await assertTransactionCompanyScope(tx,a.companyId);
    const [row]=await tx.insert(ledgerAccounts).values({...a,parentId:null,active:true}).returning({id:ledgerAccounts.id});
    accountIds.set(key(a),row.id);
  }
  const account=(a:TradingLedgerSpec)=>{const id=accountIds.get(key(a));if(!id)throw new Error("Provisioned account missing");return id;};
  const created=[];
  for(const p of pairs){
    await assertTransactionCompanyScope(tx,p.companyId);
    const supplier=await createSupplierTx(tx,p.companyId,{code:p.partner.code,legalName:p.partner.name,openingBalance:"0.00",active:true},actor);
    await assertTransactionCompanyScope(tx,propertiesId);
    const [relationship]=await tx.insert(intercompanyRelationshipPolicies).values({
      sourceCompanyId:propertiesId,destinationCompanyId:p.companyId,relationshipType:"container_trade",baseCurrency:"USD",
      sourceReceivableAccountId:account(p.receivable),destinationPayableAccountId:account(p.payable),destinationSupplierId:supplier.id,
      sourcePurchaseAccountId:account(common.purchase),sourceSalesAccountId:account(common.sales),sourceCostAccountId:account(common.cost),
      sourceChargeAccrualAccountId:account(common.charges),destinationGitAccountId:account(p.git),
      tradeEnabled:true,immediateReconciliationEnabled:false,nightlyReconciliationEnabled:false,historicalAuditEnabled:false,historicalRepairEnabled:false,
    }).returning();
    created.push({companyId:p.companyId,relationshipId:relationship.id,partnerSupplierId:supplier.id});
  }
  await tx.insert(intercompanyAuditEvents).values({eventKey:"properties-dedicated-trading-setup:v1:"+propertiesId,eventType:rehearsalOnly?"properties-dedicated-trading-setup-rehearsal":"properties-dedicated-trading-setup-test-committed",sourceCompanyId:propertiesId,actorUserId:actor.userId,
    sourceReference:plan.digest,payload:{planDigest:plan.digest,baselineDigest:baseline.digest,review:evidence.trim(),accounts:[...accountIds].map(([key,id])=>({key,id})),relationships:created,rehearsalOnly}});
  return {planDigest:plan.digest,accountIds:[...accountIds.values()],relationships:created,rehearsalOnly};
}
