import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { assertTestCutoverDatabase } from "./propertiesTestCutoverAuthority";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { getDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import type { EditIdentity, Trade } from "./tradeSyncLoadTradeTx";

type Operation="receipt"|"goods-adjustment"|"payment"|"sale";
const active=new WeakMap<DbTransaction,{tradeId:number;operation:Operation}>();

/** Only a verified committed conversion on the specifically configured demo
 * database may enter a live historical lifecycle. This is NOT a cutover writer
 * capability and cannot enable cancellation, delete, generic edits, or production.
 */
export function hasCommittedHistoricalLifecycleAuthority(tx:DbTransaction,tradeId:number,operation?:Operation){
  const capability=active.get(tx);
  return capability?.tradeId===tradeId&&(!operation||capability.operation===operation);
}
export async function withCommittedHistoricalLifecycleTx<T>(
  tx:DbTransaction,trade:Trade,identity:EditIdentity,operation:Operation,work:()=>Promise<T>
):Promise<T>{
  if(active.has(tx)||!["Admin","Owner","Developer"].includes(identity.actorRole)||
     ![trade.sourceCompanyId,trade.destinationCompanyId].includes(identity.initiatingCompanyId))
    throw new Error("Verified linked historical lifecycle authority required");
  const scope=getDatabaseScopeRuntimeContext();
  const pair=[trade.sourceCompanyId,trade.destinationCompanyId];
  if(scope?.kind!=="tenant"||scope.scopeMode!=="authorized-companies"||
      scope.companyId!==identity.initiatingCompanyId||
      pair.some(id=>id!==scope.companyId&&!scope.authorizedCompanyIds.includes(id)))
    throw new Error("Verified historical lifecycle company pair required");
  const actual=await tx.execute<{db:string}>(sql`SELECT current_database() AS db`);
  const database=assertTestCutoverDatabase(actual.rows[0]?.db??"");
  await tx.execute(sql`SELECT set_config('app.authorized_company_ids',${pair.slice().sort((a,b)=>a-b).join(",")},true)`);
  await assertTransactionCompanyScope(tx,identity.initiatingCompanyId);
  // Recheck the current account, including the role in the initiating
  // company. The enclosing API independently checks trade access.
  const authorized=await tx.execute<{ok:boolean}>(sql`SELECT EXISTS(
    SELECT 1 FROM users u WHERE u.id=${identity.actorUserId} AND u.active
      AND ((${identity.actorRole}='Developer' AND (to_jsonb(u)->>'role'='Developer'
        OR EXISTS(SELECT 1 FROM user_company_roles r WHERE r.user_id=u.id AND r.role='Developer')))
       OR (${identity.actorRole} IN ('Admin','Owner') AND EXISTS(
          SELECT 1 FROM user_company_roles r WHERE r.user_id=u.id
            AND r.company_id=${identity.initiatingCompanyId} AND r.role IN ('Admin','Owner'))))
  ) AS ok`);
  if(authorized.rows[0]?.ok!==true)throw new Error("Current linked lifecycle role could not be verified");
  const recorded=await tx.execute<{ok:boolean}>(sql`SELECT EXISTS(
    SELECT 1 FROM intercompany_trades t
    JOIN properties_purchasing_enrollments e ON e.erp_company_id=t.destination_company_id
      AND e.properties_company_id=t.source_company_id AND e.relationship_id=t.relationship_id
    JOIN intercompany_import_batch_containers bc ON bc.trade_id=t.id AND bc.physical_container_id=t.physical_container_id
    JOIN intercompany_import_batches b ON b.id=bc.batch_id AND b.origin_kind='historical-po'
    JOIN intercompany_audit_events a ON a.source_company_id=t.source_company_id
      AND a.event_type='properties-isolated-test-cutover-committed'
    WHERE t.id=${trade.id} AND t.state='active' AND t.source_company_id=${trade.sourceCompanyId}
      AND t.destination_company_id=${trade.destinationCompanyId} AND t.physical_container_id=${trade.physicalContainerId}
      AND a.payload->>'committed'='true' AND a.payload->>'database'=${database}
      AND a.payload->>'productionActivationAuthorized'='false'
      AND EXISTS(SELECT 1 FROM jsonb_array_elements(a.payload#>'{otwSummary,containers}') c
        WHERE c->>'tradeId'=t.id::text AND c->>'containerId'=t.physical_container_id::text
          AND c->>'destinationPoId'=t.destination_po_id::text AND c->>'sourcePoId'=t.original_supplier_po_id::text
          AND c->>'manifestDigest'=b.file_sha256)
  ) AS ok`);
  if(recorded.rows[0]?.ok!==true)throw new Error("No committed isolated-test conversion evidence for this historical trade");
  active.set(tx,{tradeId:trade.id,operation});
  try{return await work();}finally{active.delete(tx);}
}
