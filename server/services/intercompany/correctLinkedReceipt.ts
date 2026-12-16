import { and, eq, sql } from "drizzle-orm";
import { setInventoryValuationTx } from "../inventory/inventory-balance-writes/inventoryBalanceWrites";
import { containerSales, intercompanyAuditEvents, intercompanyDestinationReceipts, inventory } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { reverseInventoryByExactValue } from "../../inventoryHelper";
import { MoneyDecimal } from "../../lib/money";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { createDatabaseStockMovementAdapter } from "../inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../inventory/stockMovementIntegrityService";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { auditDigest, validCutoverDate } from "./payment-core/cutoverAuditCore";
import { assertHistoricalReceiptAccountingTx } from "./historical-receipt/historicalReceiptAccounting";
import { withCommittedHistoricalLifecycleTx } from "./historical-receipt/committedHistoricalLifecycleAuthority";
import { verifyPristineLinkedReceiptStockTx } from "./verifyLinkedReceiptStock";
import { verifyLinkedReceiptJournalsTx } from "./verifyLinkedReceiptJournals";
import { planLinkedReceiptInverse } from "./planLinkedReceiptInverse";
import {
  assertTradeAccess,
  rejectEdit,
  withTradeScope,
  type EditIdentity,
  loadTradeTx,
  validateRequestKey,
} from "./tradeSync";
import { IMPORT_LOCK, type Trade } from "./tradeSyncLoadTradeTx";
import { requireReceivingPairPermission } from "./receivingAccess";
import { applyLinkedTradeReceiptTx } from "./receipt";
import {
  receiptFingerprint,
  validateLinkedReceiptInput,
  type ReceiveIntercompanyTradeInput,
} from "./loadReceivableLinkedTrade";
import { linkedSaleEventKey } from "./postLinkedContainerSale";

export type CorrectLinkedReceiptInput = {
  tradeId: number;
  expectedVersion: number;
  receiptId: number;
  requestKey: string;
  action: "reverse" | "replace";
  postingDate: string;
  reason: string;
  confirmedLocalChargeCorrection: boolean;
  localChargeEvidence?: string;
  replacement?: Omit<
    ReceiveIntercompanyTradeInput,
    "tradeId" | "expectedVersion" | "requestKey" | "postingDate" | "reason"
  >;
};
type Proof = Awaited<ReturnType<typeof verifyPristineLinkedReceiptStockTx>>;
const eventKey = (receiptId: number) => "ic-linked-receipt-reversed:" + receiptId;
const EVENT = "intercompany-linked-receipt-reversed";
const money = (value: string) => new MoneyDecimal(value);

function replacementInput(input: CorrectLinkedReceiptInput): ReceiveIntercompanyTradeInput | null {
  if (!input.replacement) return null;
  return {
    ...input.replacement,
    tradeId: input.tradeId,
    expectedVersion: input.expectedVersion,
    requestKey: "replace-" + auditDigest({ tradeId: input.tradeId, receiptId: input.receiptId, key: input.requestKey }),
    postingDate: input.postingDate,
    reason: input.reason,
  };
}
function validate(input: CorrectLinkedReceiptInput) {
  validateRequestKey(input.requestKey);
  if (
    [input.tradeId, input.expectedVersion, input.receiptId].some((n) => !Number.isSafeInteger(n) || n <= 0) ||
    !validCutoverDate(input.postingDate) ||
    input.reason.trim().length < 3 ||
    input.reason.length > 1000 ||
    (input.localChargeEvidence?.length ?? 0) > 2000 ||
    !["reverse", "replace"].includes(input.action) ||
    (input.action === "replace") !== Boolean(input.replacement)
  )
    rejectEdit("A current receipt, correction date and reason are required", "IC_RECEIPT_CORRECTION_INPUT", 422);
  const replacement = replacementInput(input);
  if (replacement) validateLinkedReceiptInput(replacement);
  return replacement;
}

async function reverseStockTx(tx: DbTransaction, proof: Proof, day: string, actor: EditIdentity) {
  const { receipt, items, images } = proof;
  const adapter = createDatabaseStockMovementAdapter();
  const movementIds: number[] = [];
  for (const row of items) {
    const original = images.get(row.stockItemId)!;
    const removed = await reverseInventoryByExactValue(
      tx,
      receipt.locationId,
      row.stockItemId,
      Number(row.quantity),
      row.valueMoved,
      receipt.destinationCompanyId,
      "intercompany-destination-receipt-reversal",
      receipt.id
    );
    const scope = and(
      eq(inventory.companyId, receipt.destinationCompanyId),
      eq(inventory.locationId, receipt.locationId),
      eq(inventory.stockItemId, row.stockItemId)
    );
    const [remaining] = await tx.select().from(inventory).where(scope).for("update");
    if (
      !removed ||
      !money(removed.valueDelta).eq(money(row.valueMoved).negated()) ||
      !remaining ||
      !money(remaining.quantity).eq(original.before.quantity) ||
      !money(remaining.totalValue).eq(original.before.totalValue)
    )
      throw new Error("Receipt compensation did not restore the exact pre-receipt quantity and value");
    // Restore the pre-receipt cost memory through the inventory service; quantity and value are verified above.
    await setInventoryValuationTx(tx, {
      companyId: receipt.destinationCompanyId,
      locationId: receipt.locationId,
      stockItemId: row.stockItemId,
      before: remaining,
      averageRate: original.before.costMemory,
      totalValue: remaining.totalValue,
    });
    const movement = await postStockMovementTx(
      tx,
      {
        companyId: receipt.destinationCompanyId,
        stockItemId: row.stockItemId,
        kind: "reversal",
        fromLocationId: receipt.locationId,
        quantity: row.quantity,
        unitCost: money(row.valueMoved).div(row.quantity).toFixed(6),
        reversalOfMovementId: row.canonicalMovementId,
        occurredAt: day + "T12:00:00.000Z",
        allowNegativeStock: false,
        source: {
          sourceType: "intercompany-destination-receipt-reversal",
          sourceId: String(receipt.id),
          idempotencyKey: "ic-linked-receipt-reversal:" + receipt.id + ":" + row.stockItemId,
        },
        actor: { userId: actor.actorUserId, reason: "Exact linked offload compensation" },
      },
      adapter
    );
    if (
      movement.idempotent ||
      movement.movements.length !== 1 ||
      !money(movement.value).toDecimalPlaces(2).eq(row.valueMoved)
    )
      throw new Error("Canonical receipt compensation differs from verified stock evidence");
    movementIds.push(movement.movements[0].id);
  }
  return movementIds;
}
async function replayTx(
  tx: DbTransaction,
  trade: Trade,
  input: CorrectLinkedReceiptInput,
  fingerprint: string,
  replacement: ReceiveIntercompanyTradeInput | null
) {
  const [event] = await tx
    .select()
    .from(intercompanyAuditEvents)
    .where(eq(intercompanyAuditEvents.eventKey, eventKey(input.receiptId)));
  if (!event) return null;
  const payload = event.payload as {
    tradeId?: number;
    requestFingerprint?: string;
    receiptId?: number;
    replacementRequestKey?: string | null;
  };
  if (
    event.eventType !== EVENT ||
    event.sourceCompanyId !== trade.sourceCompanyId ||
    event.relationshipId !== trade.relationshipId ||
    payload.tradeId !== trade.id ||
    payload.receiptId !== input.receiptId ||
    payload.requestFingerprint !== fingerprint ||
    payload.replacementRequestKey !== (replacement?.requestKey ?? null)
  )
    rejectEdit("Receipt was already corrected by a different request", "IC_RECEIPT_CORRECTION_REPLAY");
  let replacementReceiptId: number | null = null;
  if (replacement) {
    const [row] = await tx
      .select()
      .from(intercompanyDestinationReceipts)
      .where(
        and(
          eq(intercompanyDestinationReceipts.tradeId, trade.id),
          eq(intercompanyDestinationReceipts.requestKey, replacement.requestKey)
        )
      );
    if (!row || row.requestFingerprint !== receiptFingerprint(replacement))
      throw new Error("Replacement receipt audit is incomplete");
    replacementReceiptId = row.id;
  }
  return { tradeId: trade.id, reversedReceiptId: input.receiptId, replacementReceiptId, replayed: true };
}
async function prepareCorrectionTx(
  tx: DbTransaction,
  trade: Trade,
  input: CorrectLinkedReceiptInput,
  actor: EditIdentity,
  replacement: ReceiveIntercompanyTradeInput | null
) {
  const data = await loadTradeTx(tx, trade.id, true, true);
  if (
    data.trade.version !== input.expectedVersion ||
    data.received?.id !== input.receiptId ||
    data.originKind !== "historical-po" ||
    data.physical.deletedAt ||
    data.physical.status !== "OTW" ||
    data.physical.offloadDate !== null
  )
    rejectEdit("Linked offload or purchase order has changed; reload", "IC_RECEIPT_CORRECTION_STALE");
  if (
    input.postingDate < data.received.postingDate ||
    input.postingDate > (await companyBusinessDate(trade.destinationCompanyId, tx))
  )
    rejectEdit("Correction date must be on or after the original receipt and not in the future");
  const [sale] = await tx
    .select({ id: containerSales.id })
    .from(containerSales)
    .where(
      and(
        eq(containerSales.companyId, trade.destinationCompanyId),
        eq(containerSales.containerId, trade.physicalContainerId)
      )
    )
    .limit(1);
  const [saleEvent] = await tx
    .select({ id: intercompanyAuditEvents.id })
    .from(intercompanyAuditEvents)
    .where(eq(intercompanyAuditEvents.eventKey, linkedSaleEventKey(trade.id)))
    .limit(1);
  if (sale || saleEvent) rejectEdit("Sold linked containers require a separate reviewed customer sale correction");
  const lifecycle = await tx.execute<{ lifecycle: boolean; payments: boolean }>(sql`SELECT
    EXISTS(SELECT 1 FROM public.intercompany_audit_events a WHERE a.event_type='intercompany-linked-receipt-lifecycle'
      AND a.payload->>'receiptId'=${String(input.receiptId)}) AS lifecycle,
    EXISTS(SELECT 1 FROM public.intercompany_receipt_local_charge_vouchers c WHERE c.trade_id=${trade.id}) AS payments`);
  if (lifecycle.rows[0]?.lifecycle)
    rejectEdit(
      "This offload has been suspended, restored or re-dated; correct it with Suspend/Restore instead",
      "IC_RECEIPT_CORRECTION_LIFECYCLE"
    );
  if (lifecycle.rows[0]?.payments)
    rejectEdit(
      "Offloads with posted local charge payments cannot be reversed or replaced; use Suspend/Restore",
      "IC_RECEIPT_CORRECTION_PAYMENTS"
    );
  const basis = await assertHistoricalReceiptAccountingTx(tx, data, input.postingDate);
  const proof = await verifyPristineLinkedReceiptStockTx(tx, data);
  if (basis !== proof.receipt.accountingBasis) rejectEdit("Receipt accounting basis changed");
  if (
    (money(proof.receipt.localChargeTotal).gt(0) || (replacement?.localCharges?.length ?? 0) > 0) &&
    (!input.confirmedLocalChargeCorrection || (input.localChargeEvidence?.trim().length ?? 0) < 8)
  )
    rejectEdit("Confirm the actual local charge correction and provide its accounting evidence");
  const journals = await verifyLinkedReceiptJournalsTx(tx, proof.receipt, proof.localCharges);
  const plan = planLinkedReceiptInverse({
    companyId: actor.initiatingCompanyId,
    destinationCompanyId: trade.destinationCompanyId,
    locationId: proof.receipt.locationId,
    activeReceiptId: proof.receipt.id,
    expectedReceiptId: input.receiptId,
    alreadyReversed: false,
    periodOpen: true,
    actualPaymentNotReversed: true,
    basis,
    landedCost: proof.receipt.landedCost,
    localCharges: proof.receipt.localChargeTotal,
    ...journals,
    items: proof.items.map((row) => {
      const image = proof.images.get(row.stockItemId)!;
      return {
        receiptId: proof.receipt.id,
        stockItemId: row.stockItemId,
        companyId: trade.destinationCompanyId,
        locationId: proof.receipt.locationId,
        latestMovementId: row.canonicalMovementId,
        originalMovementId: row.canonicalMovementId,
        hasDownstreamReference: false,
        hasUnresolvedLegacyMovement: false,
        beforeImageVerified: true,
        quantity: row.quantity,
        value: row.valueMoved,
        beforeQuantity: image.before.quantity,
        beforeValue: image.before.totalValue,
        currentQuantity: image.after.quantity,
        currentValue: image.after.totalValue,
      };
    }),
  });
  return { data, proof, journals, plan };
}
async function correctTx(
  tx: DbTransaction,
  trade: Trade,
  input: CorrectLinkedReceiptInput,
  actor: EditIdentity,
  replacement: ReceiveIntercompanyTradeInput | null
) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${IMPORT_LOCK},${trade.sourceCompanyId})`);
  const fingerprint = auditDigest({
    ...input,
    reason: input.reason.trim(),
    localChargeEvidence: input.localChargeEvidence?.trim() ?? "",
    replacement: replacement ? receiptFingerprint(replacement) : null,
  });
  const prior = await replayTx(tx, trade, input, fingerprint, replacement);
  if (prior) return prior;
  const { data, proof, plan } = await prepareCorrectionTx(tx, trade, input, actor, replacement);
  const post = async (journal: typeof plan.receipt, type: string) => {
    if (!journal) return null;
    const result = await postErpVoucherTx(tx, {
      companyId: trade.destinationCompanyId,
      voucherType: "Journal",
      currency: "USD",
      voucherDate: input.postingDate,
      sourceModule: "INTERCOMPANY_CONTAINER",
      description: "Compensate linked receipt " + proof.receipt.id + " / " + data.physical.containerNumber,
      source: { type, id: proof.receipt.id },
      actor: { userId: actor.actorUserId, reason: input.reason.trim() },
      lines: journal.lines,
    });
    if (result.replayed) throw new Error("Prior compensation voucher without matching immutable audit");
    return result.voucher.id;
  };
  const receiptReversalVoucherId = await post(plan.receipt, "ic-linked-receipt-reversal-base");
  const localReversalVoucherId = await post(plan.charges, "ic-linked-receipt-reversal-local");
  const movementIds = await reverseStockTx(tx, proof, input.postingDate, actor);
  await assertTransactionCompanyScope(tx, trade.sourceCompanyId);
  await tx.insert(intercompanyAuditEvents).values({
    eventKey: eventKey(proof.receipt.id),
    eventType: EVENT,
    relationshipId: trade.relationshipId,
    sourceCompanyId: trade.sourceCompanyId,
    actorUserId: actor.actorUserId,
    sourceReference: String(proof.receipt.id),
    payload: {
      tradeId: trade.id,
      receiptId: proof.receipt.id,
      destinationCompanyId: trade.destinationCompanyId,
      postingDate: input.postingDate,
      reason: input.reason.trim(),
      requestFingerprint: fingerprint,
      confirmedLocalChargeCorrection: input.confirmedLocalChargeCorrection,
      localChargeEvidence: input.localChargeEvidence?.trim() ?? "",
      receiptReversalVoucherId,
      localReversalVoucherId,
      movementIds,
      replacementRequestKey: replacement?.requestKey ?? null,
      noSupplierOrIntercompanyPaymentReversed: true,
    },
  });
  const next = replacement
    ? await applyLinkedTradeReceiptTx(
        tx,
        replacement,
        actor,
        { trade, fingerprint: receiptFingerprint(replacement) },
        true
      )
    : null;
  return {
    tradeId: trade.id,
    reversedReceiptId: proof.receipt.id,
    replacementReceiptId: next?.receiptId ?? null,
    replayed: false,
  };
}

/** Read-only exact effect for the dedicated uncharged permanent-reversal
 * contract. Caller owns the transaction, verified company-pair scope and
 * committed historical lifecycle capability. */
export async function planLinkedReceiptReversalTx(
  tx: DbTransaction,
  trade: Trade,
  input: CorrectLinkedReceiptInput,
  actor: EditIdentity
) {
  const replacement = validate(input);
  if (trade.id !== input.tradeId || replacement || input.action !== "reverse")
    rejectEdit("Only the selected trade's permanent receipt reversal is supported");
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${IMPORT_LOCK},${trade.sourceCompanyId})`);
  const { data, proof, journals, plan } = await prepareCorrectionTx(tx, trade, input, actor, null);
  if (money(proof.receipt.localChargeTotal).gt(0) || journals.localJournal || plan.charges)
    rejectEdit(
      "The dedicated connector reversal supports pristine receipts without local charges",
      "IC_RECEIPT_CORRECTION_PAYMENTS"
    );
  if (proof.receipt.accountingBasis !== "git" || !journals.receiptJournal || !plan.receipt)
    rejectEdit("The dedicated connector reversal requires verified Inventory/GIT accounting");
  const originalLines = journals.receiptJournal.lines.map((line) => ({
    accountId: line.ledgerAccountId,
    side: money(line.debit).gt(0) ? ("debit" as const) : ("credit" as const),
    amount: money(line.debit).gt(0) ? line.debit : line.credit,
  }));
  const reversalLines = plan.receipt.lines.map((line) => ({
    accountId: line.ledgerAccountId,
    side: money(line.debit).gt(0) ? ("debit" as const) : ("credit" as const),
    amount: money(line.debit).gt(0) ? line.debit : line.credit,
  }));
  return {
    tradeId: trade.id,
    tradeVersion: data.trade.version,
    sourceCompanyId: trade.sourceCompanyId,
    destinationCompanyId: trade.destinationCompanyId,
    relationshipId: trade.relationshipId,
    relationshipVersion: data.policy.version,
    containerId: data.physical.id,
    containerNumber: data.physical.containerNumber,
    receiptId: proof.receipt.id,
    locationId: proof.receipt.locationId,
    accountingBasis: "git" as const,
    landedCost: money(proof.receipt.landedCost).toFixed(2),
    localChargeTotal: "0.00" as const,
    inventoryValue: money(proof.receipt.landedCost).toFixed(2),
    rows: proof.items.map((row) => {
      const image = proof.images.get(row.stockItemId)!;
      return {
        stockItemId: row.stockItemId,
        quantity: new MoneyDecimal(row.quantity).toFixed(3),
        value: money(row.valueMoved).toFixed(2),
        originalMovementId: row.canonicalMovementId,
        currentQuantity: image.after.quantity,
        currentValue: image.after.totalValue,
        afterQuantity: image.before.quantity,
        afterValue: image.before.totalValue,
      };
    }),
    originalVouchers: [{ kind: "receipt" as const, voucherId: journals.receiptJournal.id, lines: originalLines }],
    reversalVouchers: [
      {
        kind: "receipt" as const,
        voucherKey: `linked-receipt-reversal-base-${proof.receipt.id}`,
        lines: reversalLines,
      },
    ],
  };
}

/** Caller-owned canonical correction. The caller must establish the exact
 * authorized pair scope and current dual-company identity before invoking. */
export async function correctLinkedReceiptTx(
  tx: DbTransaction,
  trade: Trade,
  input: CorrectLinkedReceiptInput,
  actor: EditIdentity
) {
  const replacement = validate(input);
  if (trade.id !== input.tradeId) rejectEdit("Receipt correction trade changed", "IC_RECEIPT_CORRECTION_STALE");
  if (actor.initiatingCompanyId !== trade.destinationCompanyId)
    rejectEdit("Correct linked offloads from the receiving ERP company", "IC_RECEIPT_CORRECTION_SCOPE", 403);
  return withCommittedHistoricalLifecycleTx(tx, trade, actor, "receipt", () =>
    correctTx(tx, trade, input, actor, replacement)
  );
}

/** All stock, journal and receipt-version changes commit together. Only the
 * receiving company of a committed isolated historical conversion may write. */
export async function correctLinkedReceipt(input: CorrectLinkedReceiptInput, actor: EditIdentity) {
  validate(input);
  const trade = await assertTradeAccess(input.tradeId, actor);
  if (actor.initiatingCompanyId !== trade.destinationCompanyId)
    rejectEdit("Correct linked offloads from the receiving ERP company", "IC_RECEIPT_CORRECTION_SCOPE", 403);
  await requireReceivingPairPermission(trade, actor);
  return withTradeScope(actor, [trade.sourceCompanyId, trade.destinationCompanyId], () =>
    db.transaction((tx) => correctLinkedReceiptTx(tx, trade, input, actor), { isolationLevel: "serializable" })
  );
}
