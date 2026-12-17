import { recordReversedChargeRemovalsSql } from "./retiredLocalChargeDaybook";
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { auditDigest } from "./payment-core/cutoverAuditCore";
import { LinkedReceiptCorrectionBlocked } from "./LinkedReceiptCorrectionBlocked";
import { holdLinkedReceiptTx, loadLinkedReceiptHoldStateTx } from "./holdLinkedReceiptTx";
import { loadLinkedPeriodicSuspensionPlanTx } from "./loadLinkedPeriodicSuspensionPlanTx";
import { loadLinkedReceiptCorrectionJournalsTx } from "./loadLinkedReceiptCorrectionJournalsTx";
import { assertReversedLinkedReceiptDownstreamActivity } from "./assertReversedLinkedReceiptDownstreamActivity";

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

/** Same-day mistaken receipt only. The ordinary periodic hold already removes
 * the original stock delta and retires its own liability vouchers. Verify
 * pristine stock and journal evidence before making that hold permanent.
 * A replacement is a new receipt, not a rewrite of this original posting. */
export async function reversePeriodicLinkedReceiptTx(tx: DbTransaction, input: Input) {
  const { companyId, receiptId, businessDay, actor } = input;
  const current = await verifyReversalTx(tx, input);
  const proof = await loadLinkedPeriodicSuspensionPlanTx(tx, { companyId, receiptId });
  const original = new Map(proof.evidence.map((row) => [row.stockItemId, row]));
  for (const item of proof.plan) {
    const archived = original.get(item.stockItemId);
    const hasInvalidSettlement = () =>
      !archived ||
      !new MoneyDecimal(item.settlementVariance).isZero() ||
      !new MoneyDecimal(item.shortageAdded).isZero() ||
      new MoneyDecimal(archived.before.quantity).lt(0) ||
      item.before.quantity !== archived.after.quantity ||
      item.before.totalValue !== archived.after.totalValue ||
      item.before.costMemory !== archived.after.costMemory ||
      item.after.quantity !== archived.before.quantity ||
      item.after.totalValue !== archived.before.totalValue ||
      item.after.costMemory !== archived.before.costMemory;
    if (hasInvalidSettlement()) {
      refuse("The receipt's exact original stock value or quantity no longer matches. Nothing was reversed.");
    }
  }
  // The verifier refuses cash/bank payments, changed ledger legs, settlements,
  // and anything other than the original receiving company's liability charges.
  const { documents } = await loadLinkedReceiptCorrectionJournalsTx(tx, { companyId, receiptId });
  const held = await holdLinkedReceiptTx(tx, {
    companyId,
    receiptId,
    expectedVersion: current.version,
    expectedPostingDate: businessDay,
    action: "suspend",
    businessDate: businessDay,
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
    mode: "periodic-same-day-void",
    tradeId: current.tradeId,
    receiptId,
    destinationCompanyId: companyId,
    postingDate: businessDay,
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
async function verifyReversalTx(tx: DbTransaction, input: Input) {
  const { companyId, receiptId, businessDay } = input;
  const current = await loadLinkedReceiptHoldStateTx(tx, { companyId, receiptId });
  if (
    !input.confirmedErroneousCharges ||
    current.basis !== "historical-periodic" ||
    current.state !== "active" ||
    current.version !== input.expectedVersion ||
    current.postingDate !== input.expectedPostingDate ||
    current.originalPostingDate !== businessDay ||
    current.postingDate !== businessDay ||
    (current.version !== 1 && !current.hold)
  ) {
    refuse("Only an active, unchanged same-day periodic offload with mistaken charges can be reversed here.");
  }
  await tx.execute(sql`SELECT public.erp_assert_accounting_date_open(${companyId},${businessDay}::date)`);
  const guard = await tx.execute<{ ok: boolean }>(sql`
    SELECT NOT EXISTS(SELECT 1 FROM public.container_sales s WHERE s.company_id=${companyId} AND s.container_id=${current.containerId})
      AND NOT EXISTS(SELECT 1 FROM public.intercompany_audit_events a WHERE a.event_key='ic-linked-container-sold:'||${current.tradeId})
      AND NOT EXISTS(SELECT 1 FROM public.erp_management_source_revisions a WHERE a.company_id=${companyId}
        AND a.source_kind IN ('container-charge','container-line') AND
        (a.payload->>'offloadId'=${String(-receiptId)} OR a.payload->'offloadIds' @> to_jsonb(${-receiptId}::int)))
      AND NOT EXISTS(SELECT 1 FROM public.intercompany_audit_events a WHERE a.event_type='intercompany-linked-receipt-lifecycle'
        AND a.payload->>'receiptId'=${String(receiptId)} AND
        (a.payload->>'mode' IS DISTINCT FROM 'hold' OR a.payload->>'action' NOT IN ('suspend','restore')
          OR a.payload->>'stockDay' IS DISTINCT FROM ${businessDay}))
      AS ok`);
  if (guard.rows[0]?.ok !== true)
    refuse("Sales, prior cost revisions, or unsupported lifecycle activity prevent this reversal.");

  // Match stock-writer lock order before reading movement history. This prevents
  // a concurrent adjustment from slipping between the movement proof and hold.
  await tx.execute(sql`
    SELECT i.id FROM public.inventory i
    JOIN public.intercompany_destination_receipt_items ri ON ri.stock_item_id=i.stock_item_id
      AND ri.receipt_id=${receiptId}
    WHERE i.company_id=${companyId} AND i.location_id=${current.locationId}
    ORDER BY i.stock_item_id
    FOR UPDATE OF i
  `);

  // Lock and classify every canonical movement after each original receipt
  // movement. Only same-day, exact adjustment/reversal pairs are neutral;
  // transfers, sales, later receipts and unpaired adjustments remain blocked.
  const later = await tx.execute<{
    stockItemId: number;
    receiptMovementId: number;
    id: number;
    reversalOfMovementId: number | null;
    quantityDelta: string;
    unitCost: string;
    movementKind: string;
    sourceType: string;
    sourceId: string;
    date: string;
  }>(sql`
    SELECT ri.stock_item_id AS "stockItemId",ri.canonical_movement_id::int AS "receiptMovementId",
      m.id::int AS id,m.reversal_of_movement_id::int AS "reversalOfMovementId",
      m.quantity_delta::text AS "quantityDelta",m.unit_cost::text AS "unitCost",
      m.movement_kind AS "movementKind",m.source_type AS "sourceType",m.source_id AS "sourceId",
      (m.occurred_at AT TIME ZONE 'UTC')::date::text AS date
    FROM public.intercompany_destination_receipt_items ri
    JOIN public.canonical_stock_movements m ON m.company_id=${companyId}
      AND m.location_id=${current.locationId} AND m.stock_item_id=ri.stock_item_id
      AND m.id>ri.canonical_movement_id
    WHERE ri.receipt_id=${receiptId}
    ORDER BY m.id
    FOR UPDATE OF m
  `);
  try {
    assertReversedLinkedReceiptDownstreamActivity(later.rows, { receiptId, businessDay });
  } catch {
    refuse("Subsequent stock activity must be a same-day adjustment with its exact recorded reversal. Sales, transfers, later receipts, and unresolved stock changes cannot be returned to OTW.");
  }
  return current;
}
