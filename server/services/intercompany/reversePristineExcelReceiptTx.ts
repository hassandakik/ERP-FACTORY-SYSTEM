import { prepareReopening, restoreReturns, foldReturn } from "./reopenReturnedReceipt";
import { sql } from "drizzle-orm";
import { intercompanyAuditEvents, inventoryValueMovements } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { auditDigest } from "./payment-core/cutoverAuditCore";
import { loadLinkedReceiptHoldStateTx } from "./holdLinkedReceiptTx";
import { LinkedReceiptCorrectionBlocked } from "./LinkedReceiptCorrectionBlocked";
import { money, reverseStockTx } from "./linkedReceiptReversal";
import { verifyPristineLinkedReceiptStockTx } from "./verifyLinkedReceiptStock";
import { verifyLinkedReceiptJournalsTx } from "./verifyLinkedReceiptJournals";
import { sumMoney } from "../../lib/money";
import { loadTradeTx, type EditIdentity, type Trade } from "./tradeSyncLoadTradeTx";
import { lockCompany } from "../../lib/companyLocks";

type Input = {
  receiptId: number;
  expectedVersion: number;
  expectedPostingDate: string;
  confirmedErroneousCharges: boolean;
  businessDay: string;
  reason: string;
};

function refuse(message: string): never {
  throw new LinkedReceiptCorrectionBlocked("LINKED_RECEIPT_HOLD_STATE", message);
}

/** Still as the user saw it, never re-dated, and only ever held. */
function isUnchangedReceipt(current: Awaited<ReturnType<typeof loadLinkedReceiptHoldStateTx>>, input: Input) {
  return (
    current.state === "active" &&
    current.version === input.expectedVersion &&
    current.postingDate === input.expectedPostingDate &&
    current.postingDate === current.originalPostingDate &&
    current.originalPostingDate <= input.businessDay &&
    (current.version === 1 || !!current.hold)
  );
}

/** Only the browser's existing receiving-company reversal route invokes this.
 * The connector's separate reviewed historical receipt operation is unchanged. */
export async function reversePristineExcelReceiptTx(
  tx: DbTransaction,
  trade: Trade,
  actor: EditIdentity,
  input: Input
) {
  const companyId = actor.initiatingCompanyId;
  if (trade.destinationCompanyId !== companyId || !input.confirmedErroneousCharges)
    refuse("Confirm the original receiving company's mistaken receipt");
  await lockCompany(tx, "linkedTrade", trade.sourceCompanyId);
  const data = await loadTradeTx(tx, trade.id, true);
  const receipt = eligibleReceipt(data, trade, input);
  const partial = await prepareReopening(tx, data, input.reason);
  const current = await loadLinkedReceiptHoldStateTx(tx, { companyId, receiptId: input.receiptId, reversingRevision: partial?.revisionId });
  if (!isUnchangedReceipt(current, input)) {
    refuse("Receipt changed, is on hold, or was re-dated; nothing reversed");
  }
  const day = current.originalPostingDate;
  await assertOnlyStatusHoldsTx(tx, trade, receipt.id, day);
  await lockCompany(tx, "closedPeriod", companyId);
  await tx.execute(sql`SELECT public.erp_assert_accounting_date_open(${companyId},${day}::date)`);
  await tx.execute(sql`SELECT public.erp_assert_accounting_date_open(${companyId},${input.businessDay}::date)`);
  const proof = await verifyPristineLinkedReceiptStockTx(tx, data, true, true);
  // Only v2 has the dated evidence we can compensate on the original date.
  if (!proof.hasDatedSettlement || !sumMoney(proof.items.map((item) => item.valueMoved)).eq(receipt.landedCost)) {
    refuse("Original zero-variance landed stock evidence is incomplete");
  }
  const journals = await verifyLinkedReceiptJournalsTx(tx, receipt, proof.localCharges);
  if (!journals.receiptJournal || journals.localJournal) refuse("Original Inventory/GIT journal required");
  const posting = await compensateJournal(tx, data, day, actor, { lines: journals.receiptJournal.lines, reason: input.reason });
  if (partial) await restoreReturns(tx, proof, partial, actor);
  const movementIds = await reverseStockTx(tx, proof, day, actor);
  await recordDatedReversal(tx, proof, day);
  await tx.insert(intercompanyAuditEvents).values({
    eventKey: "ic-linked-receipt-reversed:" + receipt.id,
    eventType: "intercompany-linked-receipt-reversed",
    relationshipId: trade.relationshipId,
    sourceCompanyId: trade.sourceCompanyId,
    actorUserId: actor.actorUserId,
    sourceReference: String(receipt.id),
    payload: {
      tradeId: trade.id,
      receiptId: receipt.id,
      destinationCompanyId: companyId,
      postingDate: day,
      reason: input.reason.trim(),
      requestFingerprint: auditDigest(input),
      confirmedLocalChargeCorrection: true,
      localChargeEvidence: "Verified zero local charges; no payment reversed",
      receiptReversalVoucherId: posting.voucher.id,
      localReversalVoucherId: null,
      movementIds,
      preservedSales: Array.from(proof.sales, ([stockItemId, sale]) => ({ stockItemId, ...sale })),
      replacementRequestKey: null,
      noSupplierOrIntercompanyPaymentReversed: true,
    },
  });
  if (partial) await foldReturn(tx, data, partial, actor);
  return { state: "reversed" as const, reversed: true, version: current.version, postingDate: null };
}

async function assertOnlyStatusHoldsTx(tx: DbTransaction, trade: Trade, receiptId: number, day: string) {
  const result = await tx.execute<{ ok: boolean }>(sql`
    SELECT NOT EXISTS (
      SELECT 1 FROM public.intercompany_audit_events a
      WHERE a.source_company_id=${trade.sourceCompanyId} AND a.relationship_id=${trade.relationshipId}
        AND a.payload->>'receiptId'=${String(receiptId)}
        AND a.event_type='intercompany-linked-receipt-lifecycle'
        AND (
          a.payload->>'mode'='hold' AND a.payload->>'action' IN ('suspend','restore')
          AND a.payload->>'originalPostingDate'=${day}
          AND CASE WHEN a.payload->>'action'='suspend' THEN a.payload->>'heldPostingDate'
            ELSE a.payload->>'postingDate' END=${day}
          AND COALESCE(a.payload->>'stockApplied','false')='false'
          AND a.payload->'stock'='[]'::jsonb AND a.payload->'journals'='[]'::jsonb
          AND COALESCE(a.payload->'optionalVoucherIds','[]'::jsonb)='[]'::jsonb
          AND COALESCE(a.payload->'restoredVoucherIds','[]'::jsonb)='[]'::jsonb
        ) IS DISTINCT FROM TRUE
    ) AND NOT EXISTS (
      SELECT 1 FROM public.intercompany_audit_events a
      WHERE a.source_company_id=${trade.sourceCompanyId} AND a.relationship_id=${trade.relationshipId}
        AND a.payload->>'tradeId'=${String(trade.id)}
        AND a.event_type='intercompany-linked-container-sold'
    ) AND NOT EXISTS (
      SELECT 1 FROM public.erp_management_source_revisions a
      WHERE a.company_id=${trade.destinationCompanyId}
        AND a.source_kind IN ('container-charge','container-line')
        AND (a.payload->>'offloadId'=${String(-receiptId)} OR a.payload->'offloadIds' @> to_jsonb(${-receiptId}::int))
    ) AS ok
  `);
  if (result.rows[0]?.ok !== true) refuse("Prior stock, date or sale correction requires separate review");
}

async function recordDatedReversal(tx: DbTransaction, proof: Awaited<ReturnType<typeof verifyPristineLinkedReceiptStockTx>>, day: string) {
  const { receipt } = proof;
  const companyId = receipt.destinationCompanyId;
await tx.insert(inventoryValueMovements).values(
  proof.items.map((item) => ({
    companyId,
    locationId: receipt.locationId,
    stockItemId: item.stockItemId,
    sourceNumber: "IC-RECEIPT-REVERSE-" + receipt.id,
    sourceType: "intercompany-receipt-settlement-reversal",
    sourceId: String(receipt.id),
    movementDate: day,
    quantityDelta: money(item.quantity).negated().toFixed(3),
    valueDelta: money(item.valueMoved).negated().toFixed(2),
  }))
);
}

async function compensateJournal(tx: DbTransaction, data: Awaited<ReturnType<typeof loadTradeTx>>, day: string,
  actor: EditIdentity, { lines, reason }: { lines: NonNullable<Awaited<ReturnType<typeof verifyLinkedReceiptJournalsTx>>["receiptJournal"]>["lines"]; reason: string }) {
  const receipt = data.received;
  if (!receipt) refuse("Missing active receipt");
  const companyId = receipt.destinationCompanyId;
  const posting = await postErpVoucherTx(tx, {
    companyId,
    voucherType: "Journal",
    currency: "USD",
    voucherDate: day,
    sourceModule: "INTERCOMPANY_CONTAINER",
    description: "Compensate linked receipt " + receipt.id + " / " + data.physical.containerNumber,
    source: { type: "ic-linked-receipt-reversal-base", id: receipt.id },
    actor: { userId: actor.actorUserId, reason: reason.trim() },
    lines: lines.map((row) => ({
      ledgerAccountId: row.ledgerAccountId,
      debit: row.credit,
      credit: row.debit,
    })),
  });
  if (posting.replayed) refuse("Existing reversal journal without matching reversal event");
  return posting;
}

function eligibleReceipt(data: Awaited<ReturnType<typeof loadTradeTx>>, trade: Trade, input: Input) {
  const receipt = data.received;
  if (
    data.originKind !== "excel" ||
    !receipt ||
    receipt.id !== input.receiptId ||
    receipt.accountingBasis !== "git" ||
    !money(receipt.localChargeTotal).isZero() ||
    receipt.localChargeVoucherId !== null ||
    data.physical.status !== "OTW" ||
    data.physical.offloadDate !== null ||
    data.physical.deletedAt ||
    data.trade.version !== trade.version
  ) {
    refuse("Only an active uncharged Excel Inventory/GIT receipt can use this correction");
  }
  return receipt;
}
