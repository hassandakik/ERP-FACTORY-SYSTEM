import { sql } from "drizzle-orm";
import { MoneyDecimal } from "../../lib/money";
import type { CompanyScopedTransaction } from "../security/transactionCompanyScope";
import { buildExactStockMovementReversal } from "../inventory/stockMovementReversal";
import {
  postStockMovementTx,
  type StockMovementActor,
  type StockMovementAdapter,
} from "../inventory/stockMovementIntegrityService";
import { loadLinkedReceiptCorrectionStockTx } from "./loadLinkedReceiptCorrectionStockTx";

/**
 * Stock half of first linked-receipt compensation only. The caller must open
 * the transaction and also reconcile journals, effective receipt state and
 * tracking before commit. Do not attach this helper directly to an HTTP route.
 */
export async function compensateLinkedReceiptStockTx(
  tx: CompanyScopedTransaction,
  input: { companyId: number; receiptId: number; operationVersion: number; occurredAt: string; actor: StockMovementActor },
  adapter: StockMovementAdapter,
) {
  if (!Number.isSafeInteger(input.operationVersion) || input.operationVersion < 2) {
    throw new Error("A valid linked receipt operation version is required");
  }
  const proof = await loadLinkedReceiptCorrectionStockTx(tx, input);
  const changes: { itemId: number; originalMovementId: number; reversalMovementId: number; quantity: string; value: string }[] = [];
  for (const row of proof.items) {
    const movement = await postStockMovementTx(tx, buildExactStockMovementReversal({
      original: {
        id: row.movementId, companyId: input.companyId, stockItemId: row.stockItemId, locationId: proof.locationId,
        quantityDelta: row.quantity, unitCost: row.unitCost, movementKind: "receipt",
        sourceType: "intercompany-destination-receipt", sourceId: String(proof.tradeId), reversalOfMovementId: null,
      },
      occurredAt: input.occurredAt,
      source: {
        sourceType: "intercompany-linked-receipt-compensation", sourceId: String(input.receiptId),
        idempotencyKey: `ic-receipt-compensate:${input.receiptId}:${input.operationVersion}:${row.stockItemId}`,
      },
      actor: input.actor,
    }), adapter);
    if (movement.idempotent || movement.movements.length !== 1 ||
      !new MoneyDecimal(movement.value).toDecimalPlaces(2).eq(row.value)) {
      throw new Error("Linked receipt stock compensation does not match the original");
    }

    // The general weighted-cost reversal does not restore the archived
    // seven-place cost memory, especially when the original stock was zero.
    const target = sql`location_id=${proof.locationId}
      AND stock_item_id=${row.stockItemId} AND quantity=${row.after.quantity}
      AND total_value=${row.after.totalValue} AND average_rate=${row.after.costMemory}`;
    const result = await tx.execute(row.existedBefore
      ? sql`UPDATE public.inventory SET quantity=${row.before.quantity}, total_value=${row.before.totalValue},
          average_rate=${row.before.costMemory}, last_updated=now()
          WHERE company_id=${input.companyId} AND ${target} RETURNING id`
      : sql`DELETE FROM public.inventory WHERE company_id=${input.companyId} AND ${target} RETURNING id`);
    if (!(result && typeof result === "object" && "rows" in result && Array.isArray(result.rows) && result.rows.length === 1)) {
      throw new Error("Linked receipt stock changed during compensation");
    }
    changes.push({ itemId:row.stockItemId, originalMovementId:row.movementId,
      reversalMovementId:movement.movements[0].id, quantity:row.quantity, value:row.value });
  }
  return { ...proof, changes };
}
