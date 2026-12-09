import { sql } from "drizzle-orm";
import { assertTransactionCompanyScope, type CompanyScopedTransaction } from "../security/transactionCompanyScope";
import { linkedReceiptEffectiveSql } from "./linkedReceiptEffectiveSql";

type Current = {
  tradeId:number; relationshipId:number; sourceCompanyId:number; containerId:number;
  originalPostingDate:string; state:"active"|"suspended"; version:number; hold:boolean;
  postingDate:string|null; heldPostingDate:string|null;
  localChargeVoucherId:number|null; heldOptionalVoucherIds:unknown;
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
          AND a.event_type='intercompany-linked-receipt-lifecycle') AS "heldPostingDate",
      (SELECT a.payload->'optionalVoucherIds' FROM public.intercompany_audit_events a
        WHERE a.event_key='ic-linked-receipt-lifecycle:'||r.id::text||':'||effective.version::text
          AND a.event_type='intercompany-linked-receipt-lifecycle') AS "heldOptionalVoucherIds",
      r.local_charge_voucher_id AS "localChargeVoucherId"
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
 * Suspend / Restore hold. The container returns to Tracking while suspended
 * and its local charge voucher becomes optional; no stock, canonical movement
 * or posting date changes. Restore posts the same voucher again.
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
  // Local charge vouchers follow the hold: optional while suspended, posted
  // again on restore. Only vouchers this hold made optional are flipped back.
  // Generic voucher editors refuse intercompany vouchers; this dedicated linked
  // workflow flips only this receipt's own local charge voucher, inside an open
  // period, and records the voucher ids in the immutable lifecycle event.
  const flip=async(ids:number[],optional:boolean)=>{
    for(const id of ids){
      const [voucher]=rowsOf<{date:string}>(await tx.execute(sql`
        SELECT voucher_date::text AS date FROM public.vouchers WHERE id=${id} AND company_id=${input.companyId}`));
      if(!voucher) throw new Error("Local charge voucher not found");
      await tx.execute(sql`SELECT public.erp_assert_accounting_date_open(${input.companyId},${voucher.date}::date)`);
    }
    if(!ids.length) return;
    await tx.execute(sql`SELECT set_config('app.linked_receipt_hold_voucher_ids',${ids.join(",")},true)`);
    const updated=rowsOf(await tx.execute(sql`UPDATE public.vouchers SET optional=${optional}
      WHERE company_id=${input.companyId} AND optional=${!optional} AND deleted_at IS NULL
        AND id IN (${sql.join(ids.map(id=>sql`${id}`),sql`, `)}) RETURNING id`));
    await tx.execute(sql`SELECT set_config('app.linked_receipt_hold_voucher_ids','',true)`);
    if(updated.length!==ids.length) throw new Error("Local charge voucher changed; refresh and try again");
  };
  if(input.action==="suspend") {
    if(current.state!=="active") throw new Error("This linked offload is already suspended");
    const held=current.postingDate??current.originalPostingDate;
    // Every local charge payment of the receipt (or its single legacy journal).
    const ids=current.localChargeVoucherId?rowsOf<{id:number}>(await tx.execute(sql`
      SELECT v.id FROM public.vouchers v
      WHERE v.company_id=${input.companyId} AND v.deleted_at IS NULL AND v.optional=false
        AND (v.id=${current.localChargeVoucherId} OR v.id IN (
          SELECT c.voucher_id FROM public.intercompany_receipt_local_charge_vouchers c
          WHERE c.trade_id=${current.tradeId} AND c.destination_company_id=${input.companyId}))
      ORDER BY v.id FOR UPDATE`)).map(row=>Number(row.id)):[];
    await flip(ids,true);
    transition={...base,action:"suspend",state:"suspended",postingDate:null,heldPostingDate:held,optionalVoucherIds:ids};
  } else {
    if(current.state!=="suspended"||!current.hold||!current.heldPostingDate) {
      throw new Error("This linked offload is not on hold");
    }
    const held=Array.isArray(current.heldOptionalVoucherIds)
      ? current.heldOptionalVoucherIds.map(Number).filter(id=>Number.isSafeInteger(id)&&id>0) : [];
    // A legacy journal split into payments while on hold restores all its payments.
    const ids=held.length?rowsOf<{id:number}>(await tx.execute(sql`
      SELECT v.id FROM public.vouchers v WHERE v.company_id=${input.companyId} AND v.deleted_at IS NULL AND v.optional=true
        AND (v.id IN (${sql.join(held.map(id=>sql`${id}`),sql`, `)})
          OR (${current.localChargeVoucherId ?? 0}::int IN (${sql.join(held.map(id=>sql`${id}`),sql`, `)})
            AND v.id IN (SELECT c.voucher_id FROM public.intercompany_receipt_local_charge_vouchers c
              WHERE c.trade_id=${current.tradeId} AND c.destination_company_id=${input.companyId})))
      ORDER BY v.id FOR UPDATE`)).map(row=>Number(row.id)):[];
    await flip(ids,false);
    transition={...base,action:"restore",state:"active",postingDate:current.heldPostingDate,restoredVoucherIds:ids};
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
