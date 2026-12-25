import type Decimal from "decimal.js";
import type { DbTransaction } from "../../../db";
import { MoneyDecimal } from "../../../lib/money";
import { createDatabaseStockMovementAdapter } from "../databaseStockMovementAdapter";
import { postStockMovementTx } from "../stockMovementIntegrityService";
import type { VoucherStockReversalInput } from "./computeVoucherStockReversalDeltas";

const canonicalStockMovementAdapter = createDatabaseStockMovementAdapter();

function getActor(input: VoucherStockReversalInput) {
  return input.actor
    ? {
        userId: input.actor.userId ?? undefined,
        username: input.actor.username ?? undefined,
        reason: input.actor.reason,
      }
    : undefined;
}

/** Posts the canonical stock movement of one reversed line. */
export function reversalMovementPoster(tx: DbTransaction, input: VoucherStockReversalInput) {
  const actor = getActor(input);
  return async (params: {
    stockItemId: number;
    quantity: Decimal;
    unitCost: Decimal;
    fromLocationId?: number;
    toLocationId?: number;
    kind: "transfer" | "adjustment";
    sourceSuffix: string;
    keySuffix: string;
    lineId: number;
  }) => {
    if (params.quantity.isZero()) return;
    await postStockMovementTx(
      tx,
      {
        companyId: input.companyId,
        stockItemId: params.stockItemId,
        kind: params.kind,
        quantity: params.quantity.abs().toString(),
        unitCost: (params.unitCost.isNegative() ? new MoneyDecimal(0) : params.unitCost).toString(),
        fromLocationId: params.fromLocationId,
        toLocationId: params.toLocationId,
        occurredAt: input.occurredAt,
        source: {
          sourceType: `${input.sourcePrefix}_${params.sourceSuffix}`,
          sourceId: String(input.voucher.id),
          idempotencyKey: `${input.keyPrefix}:${params.keySuffix}:${input.companyId}:${input.voucher.id}:${params.lineId}`,
        },
        actor,
        allowNegativeStock: true,
      },
      canonicalStockMovementAdapter
    );
  };
}
