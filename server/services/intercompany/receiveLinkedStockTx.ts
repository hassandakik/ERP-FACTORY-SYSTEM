// Extracted from ./receipt.ts
import { linkedReceiptStockEvidence } from "./linkedReceiptStockEvidence";
import { intercompanyDestinationReceiptItems } from "@shared/schema";
import { type DbTransaction } from "../../db";
import { receiveInventoryAtValue } from "../../inventoryHelper";
import { createDatabaseStockMovementAdapter } from "../inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../inventory/stockMovementIntegrityService";
import { cents } from "./payment-core/tradeRevisionMath";
import { exactAmount } from "./payment-core/cutoverAuditCore";
import { rejectEdit, type EditIdentity } from "./tradeSync";
import { type ReceiveIntercompanyTradeInput } from "./loadReceivableLinkedTrade";
import { planLinkedTradeReceipt } from "./planLinkedTradeReceipt";

type ReceiptPlan = Extract<Awaited<ReturnType<typeof planLinkedTradeReceipt>>, { done: false }>;
export async function receiveLinkedStockTx(
  tx: DbTransaction,
  input: ReceiveIntercompanyTradeInput,
  actor: EditIdentity,
  {
    rows,
    trade,
    receiptId,
    voucherId,
    sourceRevision,
  }: {
    rows: ReceiptPlan["rows"];
    trade: ReceiptPlan["data"]["trade"];
    receiptId: number;
    voucherId: number | undefined;
    sourceRevision: ReceiptPlan["sourceRevision"];
  }
) {
  const adapter = createDatabaseStockMovementAdapter();
  const occurredAt = input.postingDate + "T12:00:00.000Z";
  const stockEvidence: ReturnType<typeof linkedReceiptStockEvidence>[] = [];
  const settlements: {
    stockItemId: number;
    quantity: string;
    grossValue: string;
    valueDelta: string;
    cogsVariance: string;
  }[] = [];
  for (const row of rows) {
    const { received, valueDelta, variance } = await settleReceiptTx(tx, input, row, trade, voucherId);
    settlements.push({
      stockItemId: row.stockItemId,
      quantity: row.quantity,
      grossValue: row.value,
      valueDelta: valueDelta.toFixed(2),
      cogsVariance: variance.toFixed(2),
    });
    const movement = await canonicalReceiptTx(tx, input, row, { trade, actor, occurredAt, sourceRevision, adapter });
    stockEvidence.push(
      linkedReceiptStockEvidence({
        companyId: trade.destinationCompanyId,
        receiptId,
        locationId: input.locationId,
        stockItemId: row.stockItemId,
        movementId: movement.movements[0].id,
        receivedQuantity: exactAmount(row.quantity).toFixed(3),
        receivedValue: valueDelta.toFixed(2),
        image: received.exactReceiptImage,
        ...(input.allowStockVariance === true
          ? { settlement: { grossValue: cents(row.value).toFixed(2), cogsVariance: variance.toFixed(2) } }
          : {}),
      })
    );
    await tx.insert(intercompanyDestinationReceiptItems).values({
      receiptId,
      stockItemId: row.stockItemId,
      quantity: row.quantity,
      landedValue: row.value,
      // The immutable receipt item represents the gross canonical movement.
      // Approved shortage settlement is a distinct valued adjustment, with
      // exact net change and COGS evidence recorded below in the same transaction.
      valueMoved: cents(row.value).toFixed(2),
      canonicalMovementId: movement.movements[0].id,
    });
  }

  return { stockEvidence, settlements };
}
async function settleReceiptTx(
  tx: DbTransaction,
  input: ReceiveIntercompanyTradeInput,
  row: ReceiptPlan["rows"][number],
  trade: ReceiptPlan["data"]["trade"],
  voucherId: number | undefined
) {
  const received = await receiveInventoryAtValue(tx, {
    locationId: input.locationId,
    stockItemId: row.stockItemId,
    quantity: row.quantity,
    value: row.value,
    companyId: trade.destinationCompanyId,
    sourceVoucherType: "intercompany-destination-receipt",
    captureExactReceiptImage: true,
    ...(voucherId !== undefined ? { sourceVoucherId: voucherId } : {}),
  });
  const valueDelta = cents(received.valueDelta);
  const variance = cents(received.shortageSettlementVariance);
  if (!valueDelta.plus(variance).eq(cents(row.value))) {
    rejectEdit("Receipt and shortage settlement do not conserve landed cost", "IC_RECEIPT_STOCK_VARIANCE");
  }
  if (input.allowStockVariance !== true && (!valueDelta.eq(cents(row.value)) || !variance.isZero())) {
    rejectEdit(
      "Receipt inventory value differs from the verified GIT cost; transaction rolled back",
      "IC_RECEIPT_STOCK_VARIANCE"
    );
  }
  return { received, valueDelta, variance };
}
async function canonicalReceiptTx(
  tx: DbTransaction,
  input: ReceiveIntercompanyTradeInput,
  row: ReceiptPlan["rows"][number],
  {
    trade,
    actor,
    occurredAt,
    sourceRevision,
    adapter,
  }: {
    trade: ReceiptPlan["data"]["trade"];
    actor: EditIdentity;
    occurredAt: string;
    sourceRevision: ReceiptPlan["sourceRevision"];
    adapter: ReturnType<typeof createDatabaseStockMovementAdapter>;
  }
) {
  const movement = await postStockMovementTx(
    tx,
    {
      companyId: trade.destinationCompanyId,
      stockItemId: row.stockItemId,
      kind: "receipt",
      quantity: row.quantity,
      unitCost: cents(row.value).div(row.quantity).toFixed(6),
      toLocationId: input.locationId,
      occurredAt,
      source: {
        sourceType: "intercompany-destination-receipt",
        sourceId: String(trade.id),
        idempotencyKey:
          "ic-destination-receipt:" + trade.id + ":" + row.stockItemId + (sourceRevision ? ":" + sourceRevision : ""),
      },
      actor: { userId: actor.actorUserId, reason: input.reason.trim() },
      allowNegativeStock: false,
    },
    adapter
  );
  if (!cents(movement.value).eq(cents(row.value))) {
    rejectEdit("Canonical stock movement value does not match gross ERP landed receipt", "IC_RECEIPT_CANONICAL_VALUE");
  }
  if (movement.idempotent || movement.movements.length !== 1) {
    rejectEdit("Duplicated or incomplete canonical destination stock receipt", "IC_RECEIPT_REPLAY");
  }
  return movement;
}
