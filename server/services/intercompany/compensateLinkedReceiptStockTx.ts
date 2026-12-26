import { MoneyDecimal } from "../../lib/money";
import type { CompanyScopedTransaction } from "../security/transactionCompanyScope";
import { buildExactStockMovementReversal } from "../inventory/stockMovementReversal";
import {
  postStockMovementTx,
  type StockMovementActor,
  type StockMovementAdapter,
} from "../inventory/stockMovementIntegrityService";
import { restoreRecordedInventoryBalanceTx } from "../inventory/inventory-balance-writes/inventoryRowWrites";
import { loadLinkedReceiptCorrectionStockTx } from "./loadLinkedReceiptCorrectionStockTx";

type StockCompensation = {
  itemId: number;
  originalMovementId: number;
  reversalMovementId: number;
  quantity: string;
  value: string;
};

/**
 * Stock half of first linked-receipt compensation only. The caller must open
 * the transaction and also reconcile journals, effective receipt state and
 * tracking before commit. Do not attach this helper directly to an HTTP route.
 */
export async function compensateLinkedReceiptStockTx(
  tx: CompanyScopedTransaction,
  input: {
    companyId: number;
    receiptId: number;
    operationVersion: number;
    occurredAt: string;
    actor: StockMovementActor;
  },
  adapter: StockMovementAdapter
) {
  if (!Number.isSafeInteger(input.operationVersion) || input.operationVersion < 2) {
    throw new Error("A valid linked receipt operation version is required");
  }
  const proof = await loadLinkedReceiptCorrectionStockTx(tx, input);
  const changes: StockCompensation[] = [];
  for (const row of proof.items) {
    const movement = await postStockMovementTx(
      tx,
      buildExactStockMovementReversal({
        original: {
          id: row.movementId,
          companyId: input.companyId,
          stockItemId: row.stockItemId,
          locationId: proof.locationId,
          quantityDelta: row.quantity,
          unitCost: row.unitCost,
          movementKind: "receipt",
          sourceType: "intercompany-destination-receipt",
          sourceId: String(proof.tradeId),
          reversalOfMovementId: null,
        },
        occurredAt: input.occurredAt,
        source: {
          sourceType: "intercompany-linked-receipt-compensation",
          sourceId: String(input.receiptId),
          idempotencyKey: `ic-receipt-compensate:${input.receiptId}:${input.operationVersion}:${row.stockItemId}`,
        },
        actor: input.actor,
      }),
      adapter
    );
    if (
      movement.idempotent ||
      movement.movements.length !== 1 ||
      !new MoneyDecimal(movement.value).toDecimalPlaces(2).eq(row.value)
    ) {
      throw new Error("Linked receipt stock compensation does not match the original");
    }

    // The general weighted-cost reversal does not restore the archived
    // seven-place cost memory, especially when the original stock was zero.
    const restored = await restoreRecordedInventoryBalanceTx(
      tx,
      { companyId: input.companyId, locationId: proof.locationId, stockItemId: row.stockItemId },
      row.after,
      row.existedBefore ? row.before : null
    );
    if (!restored) {
      throw new Error("Linked receipt stock changed during compensation");
    }
    changes.push({
      itemId: row.stockItemId,
      originalMovementId: row.movementId,
      reversalMovementId: movement.movements[0].id,
      quantity: row.quantity,
      value: row.value,
    });
  }
  return { ...proof, changes };
}
