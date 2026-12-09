import { sql } from "drizzle-orm";
import { assertTransactionCompanyScope, type CompanyScopedTransaction } from "../security/transactionCompanyScope";
import { linkedReceiptEffectiveSql } from "./linkedReceiptEffectiveSql";

type Current = {
  tradeId:number; relationshipId:number; sourceCompanyId:number; containerId:number;
  originalPostingDate:string; state:"active"|"suspended"; version:number; hold:boolean;
  postingDate:string|null; heldPostingDate:string|null;
};

function rowsOf<T>(result:unknown):T[] {
  if(result && typeof result==="object" && "rows" in result && Array.isArray(result.rows)) return result.rows as T[];
  throw new Error("Linked receipt hold query did not return rows");
}

/** Read the locked receipt's effective lifecycle state. */
export async function loadLinkedReceiptHoldStateTx(
  tx:CompanyScopedTransaction, input:{companyId:number;receiptId:number},
) {
  if(!Number.isSafeInteger(input.receiptId)||input.receiptId<1) throw new Error("Invalid receipt");
  const companyId=await assertTransactionCompanyScope(tx,input.companyId);
  const found=rowsOf<Current>(await tx.execute(sql`
    SELECT t.id AS "tradeId", r.relationship_id AS "relationshipId", t.source_company_id AS "sourceCompanyId",
      t.physical_container_id AS "containerId", r.posting_date::text AS "originalPostingDate",
      effective.state, effective.version, effective.hold, effective.posting_date::text AS "postingDate",
      (SELECT a.payload->>'heldPostingDate' FROM public.intercompany_audit_events a
        WHERE a.event_key='ic-linked-receipt-lifecycle:'||r.id::text||':'||effective.version::text
          AND a.event_type='intercompany-linked-receipt-lifecycle') AS "heldPostingDate"
    FROM public.intercompany_destination_receipts r
    JOIN public.intercompany_trades t ON t.id=r.trade_id AND t.destination_company_id=r.destination_company_id
      AND t.relationship_id=r.relationship_id AND t.state='active'
    CROSS JOIN LATERAL (${sql.raw(linkedReceiptEffectiveSql)}) effective
    WHERE r.id=${input.receiptId} AND r.destination_company_id=${companyId}
    FOR UPDATE OF t,r
  `));
  if(found.length!==1) throw new Error("Linked receipt not found in the active company");
  return {...found[0],version:Number(found[0].version)};
}

/**
 * Status-only Suspend / Restore. The container returns to Tracking while
 * suspended, but no stock, canonical movement, voucher or posting date is
 * changed, so accounting is identical before, during and after the hold.
 * Each step appends one immutable lifecycle event under a unique version key.
 */
export async function holdLinkedReceiptTx(
  tx:CompanyScopedTransaction,
  input:{companyId:number;receiptId:number;expectedVersion:number;action:"suspend"|"restore";actor:{userId:string;reason:string}},
) {
  if(!input.actor.userId?.trim()||input.actor.reason.trim().length<3||input.actor.reason.length>1000) {
    throw new Error("A reason is required");
  }
  const current=await loadLinkedReceiptHoldStateTx(tx,input);
  if(current.version!==input.expectedVersion) throw new Error("Linked receipt changed; refresh the offload and try again");
  let transition:Record<string,unknown>;
  const version=current.version+1;
  const base={mode:"hold",version,receiptId:input.receiptId,tradeId:current.tradeId,
    destinationCompanyId:input.companyId,originalPostingDate:current.originalPostingDate,
    reason:input.actor.reason,stock:[],journals:[]};
  if(input.action==="suspend") {
    if(current.state!=="active") throw new Error("This linked offload is already suspended");
    const held=current.postingDate??current.originalPostingDate;
    transition={...base,action:"suspend",state:"suspended",postingDate:null,heldPostingDate:held};
  } else {
    if(current.state!=="suspended"||!current.hold||!current.heldPostingDate) {
      throw new Error("This linked offload is not on hold");
    }
    transition={...base,action:"restore",state:"active",postingDate:current.heldPostingDate};
  }
  const written=rowsOf(await tx.execute(sql`
    INSERT INTO public.intercompany_audit_events
      (event_key,relationship_id,source_company_id,actor_user_id,event_type,source_reference,payload)
    VALUES (${`ic-linked-receipt-lifecycle:${input.receiptId}:${version}`},${current.relationshipId},
      ${current.sourceCompanyId},${input.actor.userId},'intercompany-linked-receipt-lifecycle',
      ${String(current.containerId)},${JSON.stringify(transition)}::jsonb)
    RETURNING id
  `));
  if(written.length!==1) throw new Error("Linked receipt hold could not be recorded");
  return transition as {state:"active"|"suspended";version:number;postingDate:string|null}&Record<string,unknown>;
}
