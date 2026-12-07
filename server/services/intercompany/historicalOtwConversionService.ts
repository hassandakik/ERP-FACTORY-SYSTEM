import { sql } from "drizzle-orm";
import { db } from "../../db";
import { TradingImportError } from "./containerTradingWorkbook";
import { loadPropertiesCutoverBaselineTx,withPropertiesCutoverAuditScope,type AuditInput } from "./capturePropertiesCutoverBaseline";
import { prepareHistoricalOtwPlan,type HistoricalOtwRequest } from "./prepareHistoricalOtwPlan";
import { previouslyTransferredSupplierIds } from "./supplierHistoryEvidence";
import { applyHistoricalOtwRehearsalTx,previouslyConvertedContainerIds } from "./applyHistoricalOtwRehearsalTx";

type Request=AuditInput&HistoricalOtwRequest;
export async function previewHistoricalOtwConversion(input:Request){
  return withPropertiesCutoverAuditScope(input,ids=>db.transaction(async tx=>{
    const baseline=await loadPropertiesCutoverBaselineTx(tx,input,ids);
    if(baseline.digest!==input.baselineDigest)throw new TradingImportError(409,"Accounting evidence changed; capture a new baseline");
    const prior=await previouslyTransferredSupplierIds(tx,baseline.data.documents.supplierMasters.filter(s=>s.companyId===input.erpCompanyId).map(s=>s.id));
    const priorContainers=await previouslyConvertedContainerIds(tx,input.containerIds);
    try{return prepareHistoricalOtwPlan(baseline,input,prior,priorContainers);}
    catch(error){throw new TradingImportError(400,error instanceof Error?error.message:"Invalid historical OTW preview");}
  },{isolationLevel:"repeatable read",accessMode:"read only"}));
}

/** Combined supplier/OTW conversion rehearsal always rolls back; no write route. */
export async function rehearseHistoricalOtwConversion(input:Request&{username:string;expectedPlanDigest:string}){
  if(process.env.NODE_ENV!=="test")throw new Error("Historical PO rehearsal is restricted to disposable test databases");
  class Rollback extends Error{
    constructor(readonly result:Awaited<ReturnType<typeof applyHistoricalOtwRehearsalTx>>){super("Rollback historical PO rehearsal");}
  }
  return withPropertiesCutoverAuditScope(input,async ids=>{
    try{
      await db.transaction(async tx=>{
        // Same supplier cutover lock plus the normal linked trading source lock.
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${"properties-supplier-centralization:"+input.erpCompanyId}))`);
        await tx.execute(sql`SELECT pg_advisory_xact_lock(741235,${input.propertiesCompanyId})`);
        const baseline=await loadPropertiesCutoverBaselineTx(tx,input,ids);
        if(baseline.digest!==input.baselineDigest)throw new TradingImportError(409,"Accounting evidence changed");
        const result=await applyHistoricalOtwRehearsalTx(tx,baseline,input,input.expectedPlanDigest,input);
        throw new Rollback(result);
      },{isolationLevel:"serializable"});
      throw new Error("Historical PO rehearsal did not roll back");
    }catch(error){
      if(error instanceof Rollback)return {...error.result,rolledBack:true};
      throw error;
    }
  });
}
