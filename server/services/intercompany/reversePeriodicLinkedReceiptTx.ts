import { recordReversedChargeRemovalsSql } from "./retiredLocalChargeDaybook";
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { auditDigest } from "./payment-core/cutoverAuditCore";
import { LinkedReceiptCorrectionBlocked } from "./LinkedReceiptCorrectionBlocked";
import { holdLinkedReceiptTx, loadLinkedReceiptHoldStateTx } from "./holdLinkedReceiptTx";
import { loadLinkedPeriodicSuspensionPlanTx } from "./loadLinkedPeriodicSuspensionPlanTx";
import { loadLinkedReceiptCorrectionJournalsTx } from "./loadLinkedReceiptCorrectionJournalsTx";

type Input = {
  companyId: number;
  receiptId: number;
  expectedVersion: number;
  expectedPostingDate: string;
  businessDay: string;
  confirmedErroneousCharges: boolean;
  actor: { userId: string; reason: string };
};

function refuse(message: string): never {
  throw new LinkedReceiptCorrectionBlocked("LINKED_RECEIPT_HOLD_STATE", message);
}

/** Mistaken periodic receipt in an open accounting period. Remove its exact original quantity
 * and carrying value while preserving every later stock movement. Any resulting
 * shortage is represented by inventory_negative_layers; the original receipt,
 * supplier purchase and genuine cash movements remain in their audit history.
 * A replacement is a new receipt, not a rewrite of this original posting. */
export async function reversePeriodicLinkedReceiptTx(tx: DbTransaction, input: Input) {
  const { companyId, receiptId, businessDay, actor } = input;
  const current = await verifyReversalTx(tx, input);
  // Correct a mistaken posting on its original accounting date, even when
  // the operator acts later. The existing database void guard requires the
  // receipt, original liability vouchers and exact stock compensation to
  // share that date. The audit event still records when the correction occurred.
  const correctionDay = current.originalPostingDate;
  const proof = await loadLinkedPeriodicSuspensionPlanTx(tx, { companyId, receiptId });
  // The receipt is removed at its exact original quantity and value even when
  // later stock use means the resulting on-hand balance becomes negative.
  // Preserve all later movements; only the receipt's own local liability charges
  // are retired by the dedicated hold workflow.
  for (const item of proof.plan) {
    const archived = proof.evidence.find((row) => row.stockItemId === item.stockItemId);
    if (!archived) {
      refuse("The original receipt cost cannot be proven exactly. Nothing was reversed.");
    }
  }
  // The verifier refuses cash/bank payments, changed ledger legs, settlements,
  // and anything other than the original receiving company's liability charges.
  const { documents } = await loadLinkedReceiptCorrectionJournalsTx(tx, { companyId, receiptId });
  const held = await holdLinkedReceiptTx(tx, {
    companyId,
    receiptId,
    expectedVersion: current.version,
    expectedPostingDate: correctionDay,
    action: "suspend",
    businessDate: correctionDay,
    actor,
  });
  const retired = held.optionalVoucherIds;
  if (
    !Array.isArray(retired) ||
    retired.length !== documents.length ||
    documents.some((doc) => !retired.includes(doc.id))
  ) {
    refuse("Not all verified local charges were reversed.");
  }
  const payload = {
    // Retain the persisted mode: same accounting day, not same execution day.
    mode: "periodic-same-day-void",
    tradeId: current.tradeId,
    receiptId,
    destinationCompanyId: companyId,
    postingDate: correctionDay,
    performedBusinessDate: businessDay,
    holdVersion: held.version,
    reason: actor.reason.trim(),
    requestFingerprint: auditDigest(input),
    confirmedLocalChargeCorrection: true,
    localChargeEvidence: "Operator confirmed erroneous offload postings; no actual cash or supplier payment reversed",
    receiptReversalVoucherId: null,
    localReversalVoucherId: null,
    retiredVoucherIds: retired,
    noSupplierOrIntercompanyPaymentReversed: true,
  };
  const written = await tx.execute<{ id: number }>(sql`
    INSERT INTO public.intercompany_audit_events
      (event_key,relationship_id,source_company_id,actor_user_id,event_type,source_reference,payload)
    VALUES (${"ic-linked-receipt-reversed:" + receiptId},${current.relationshipId},${current.sourceCompanyId},
      ${actor.userId},'intercompany-linked-receipt-reversed',${String(receiptId)},${JSON.stringify(payload)}::jsonb)
    RETURNING id`);
  if (written.rows.length !== 1) refuse("The permanent reversal could not be audited.");
  if (retired.length) {
    const removed = await tx.execute(sql`${sql.raw(recordReversedChargeRemovalsSql)}${written.rows[0].id}
      AND v.company_id = ${companyId} ON CONFLICT (event_key) DO NOTHING RETURNING id`);
    if (removed.rows.length !== retired.length) refuse("Could not retire all reversed charge vouchers.");
  }
  return { state: "reversed" as const, version: held.version, postingDate: null, reversed: true };
}
export async function verifyReversalTx(tx: DbTransaction, input: Input) {
  const { companyId, receiptId, businessDay } = input;
  const current = await loadLinkedReceiptHoldStateTx(tx, { companyId, receiptId });
  if (
    !input.confirmedErroneousCharges ||
    current.basis !== "historical-periodic" ||
    current.state !== "active" ||
    current.version !== input.expectedVersion ||
    current.postingDate !== input.expectedPostingDate ||
    current.originalPostingDate > businessDay ||
    current.postingDate !== current.originalPostingDate ||
    (current.version !== 1 && !current.hold)
  ) {
    refuse(
      "Only an active, unchanged periodic offload with mistaken charges and an open original date can be reversed here."
    );
  }
  await tx.execute(sql`SELECT public.erp_assert_accounting_date_open(${companyId},${businessDay}::date)`);
  await tx.execute(
    sql`SELECT public.erp_assert_accounting_date_open(${companyId},${current.originalPostingDate}::date)`
  );
  const guard = await tx.execute<{ ok: boolean }>(sql`
    SELECT NOT EXISTS(SELECT 1 FROM public.erp_management_source_revisions a WHERE a.company_id=${companyId}
        AND a.source_kind IN ('container-charge','container-line') AND
        (a.payload->>'offloadId'=${String(-receiptId)} OR a.payload->'offloadIds' @> to_jsonb(${-receiptId}::int)))
      AND NOT EXISTS(SELECT 1 FROM public.intercompany_audit_events a WHERE a.event_type='intercompany-linked-receipt-lifecycle'
        AND a.payload->>'receiptId'=${String(receiptId)} AND
        (a.payload->>'mode' IS DISTINCT FROM 'hold' OR a.payload->>'action' NOT IN ('suspend','restore')
          OR a.payload->>'stockDay' IS DISTINCT FROM ${current.originalPostingDate}))
      AS ok`);
  if (guard.rows[0]?.ok !== true)
    refuse("Prior cost revisions or unsupported lifecycle activity prevent this reversal.");

  return current;
}
