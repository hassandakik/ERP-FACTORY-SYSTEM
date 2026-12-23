// Extracted from ./receipt.ts
import { linkedReceiptStockEvidence } from "./linkedReceiptStockEvidence";
import { intercompanyDestinationReceiptItems } from "@shared/schema";
import { type DbTransaction } from "../../db";
import type { InventoryBatch } from "../inventory/stock-batch/inventoryBatch";
import { openInventoryBatchTx } from "../inventory/stock-batch/openInventoryBatch";
import { openStockMovementBatchTx } from "../inventory/stock-batch/stockMovementBatch";
import { statementChunks } from "../inventory/stock-batch/stockRowKeys";
import type { StockMovementRequest, StockMovementResult } from "../inventory/stockMovementIntegrityService";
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
  const occurredAt = input.postingDate + "T12:00:00.000Z";
  const settlements: {
    stockItemId: number;
    quantity: string;
    grossValue: string;
    valueDelta: string;
    cogsVariance: string;
  }[] = [];
  const companyId = trade.destinationCompanyId;
  const stockItemIds = rows.map((row) => row.stockItemId);
  const inventoryRows = await openInventoryBatchTx(tx, {
    companyId,
    keys: stockItemIds.map((stockItemId) => ({ locationId: input.locationId, stockItemId })),
    createMissing: true,
  });
  const journal = await openStockMovementBatchTx(tx, { companyId, stockItemIds, locationIds: [input.locationId] });
  const lines = rows.map((row) => {
    const { received, valueDelta, variance } = settleReceipt(inventoryRows, input, row, voucherId);
    settlements.push({
      stockItemId: row.stockItemId,
      quantity: row.quantity,
      grossValue: row.value,
      valueDelta: valueDelta.toFixed(2),
      cogsVariance: variance.toFixed(2),
    });
    const request = receiptMovement(input, row, { trade, actor, occurredAt, sourceRevision });
    assertReceiptMovementValue(journal.stage(request), row);
    return { row, received, valueDelta, variance, movementKey: request.source.idempotencyKey };
  });
  await inventoryRows.flush();
  const stockEvidence = await recordReceiptItemsTx(tx, input, {
    companyId,
    receiptId,
    lines,
    movements: await journal.flush(),
  });

  return { stockEvidence, settlements };
}

interface ReceivedLine extends ReturnType<typeof settleReceipt> {
  row: ReceiptPlan["rows"][number];
  movementKey: string;
}

/** Writes the immutable receipt items, each naming its canonical movement, and returns their stock evidence. */
async function recordReceiptItemsTx(
  tx: DbTransaction,
  input: ReceiveIntercompanyTradeInput,
  {
    companyId,
    receiptId,
    lines,
    movements,
  }: {
    companyId: number;
    receiptId: number;
    lines: readonly ReceivedLine[];
    movements: ReadonlyMap<string, StockMovementResult>;
  }
) {
  const stockEvidence: ReturnType<typeof linkedReceiptStockEvidence>[] = [];
  const receiptItems: Array<typeof intercompanyDestinationReceiptItems.$inferInsert> = [];
  for (const { row, received, valueDelta, variance, movementKey } of lines) {
    const movementId = receiptMovementId(movements.get(movementKey), row);
    stockEvidence.push(
      linkedReceiptStockEvidence({
        companyId,
        receiptId,
        locationId: input.locationId,
        stockItemId: row.stockItemId,
        movementId,
        receivedQuantity: exactAmount(row.quantity).toFixed(3),
        receivedValue: valueDelta.toFixed(2),
        image: received.exactReceiptImage,
        ...(input.allowStockVariance === true
          ? { settlement: { grossValue: cents(row.value).toFixed(2), cogsVariance: variance.toFixed(2) } }
          : {}),
      })
    );
    receiptItems.push({
      receiptId,
      stockItemId: row.stockItemId,
      quantity: row.quantity,
      landedValue: row.value,
      // The immutable receipt item represents the gross canonical movement.
      // Approved shortage settlement is a distinct valued adjustment, with
      // exact net change and COGS evidence recorded below in the same transaction.
      valueMoved: cents(row.value).toFixed(2),
      canonicalMovementId: movementId,
    });
  }
  for (const chunk of statementChunks(receiptItems)) await tx.insert(intercompanyDestinationReceiptItems).values(chunk);
  return stockEvidence;
}

function settleReceipt(
  inventoryRows: InventoryBatch,
  input: ReceiveIntercompanyTradeInput,
  row: ReceiptPlan["rows"][number],
  voucherId: number | undefined
) {
  const received = inventoryRows.receiveAtValue({
    locationId: input.locationId,
    stockItemId: row.stockItemId,
    quantity: row.quantity,
    value: row.value,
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

function receiptMovement(
  input: ReceiveIntercompanyTradeInput,
  row: ReceiptPlan["rows"][number],
  {
    trade,
    actor,
    occurredAt,
    sourceRevision,
  }: {
    trade: ReceiptPlan["data"]["trade"];
    actor: EditIdentity;
    occurredAt: string;
    sourceRevision: ReceiptPlan["sourceRevision"];
  }
): StockMovementRequest {
  return {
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
  };
}

function assertReceiptMovementValue(movement: { value: string }, row: ReceiptPlan["rows"][number]) {
  if (!cents(movement.value).eq(cents(row.value))) {
    rejectEdit("Canonical stock movement value does not match gross ERP landed receipt", "IC_RECEIPT_CANONICAL_VALUE");
  }
}

function receiptMovementId(movement: StockMovementResult | undefined, row: ReceiptPlan["rows"][number]): number {
  if (movement) assertReceiptMovementValue(movement, row);
  if (!movement || movement.idempotent || movement.movements.length !== 1) {
    rejectEdit("Duplicated or incomplete canonical destination stock receipt", "IC_RECEIPT_REPLAY");
  }
  return movement.movements[0].id;
}
