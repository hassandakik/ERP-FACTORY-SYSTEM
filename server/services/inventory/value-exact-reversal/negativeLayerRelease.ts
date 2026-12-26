/** Shortage layers that a restored quantity resolves: quantity bookkeeping only, no value. */
import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { toInventoryDecimal } from "../../../lib/inventoryMath";
import { resultRows } from "../../../lib/queryResult";

const ZERO = new Decimal(0);
const QTY_DP = 3;
const QTY_EPSILON = new Decimal("0.0005");

export type InventoryScope = { companyId: number; locationId: number; stockItemId: number };

type NegativeLayerRow = {
  id: number;
  qty: string | number | null;
};

/** Remove only the negative layer created by the specific temporary hold. */
export async function releaseHoldShortage(
  tx: DbTransaction,
  { companyId, locationId, stockItemId }: InventoryScope,
  source: string,
  quantityToRelease: Decimal
): Promise<void> {
  if (quantityToRelease.lte(QTY_EPSILON)) return;
  const result = await tx.execute(sql`
    DELETE FROM inventory_negative_layers
    WHERE company_id = ${companyId} AND location_id = ${locationId}
      AND stock_item_id = ${stockItemId} AND source_voucher_type = ${source}
      AND source_voucher_id IS NULL AND qty = ${quantityToRelease.toFixed(QTY_DP)}
    RETURNING id
  `);
  if (resultRows(result).length !== 1) throw new Error("The original receipt hold shortage could not be verified");
}

/**
 * Release only the shortage quantity that an incoming historical reversal
 * actually resolves. A historical reversal is not a new receipt, so no cost
 * variance is booked; this only keeps the shortage ledger quantity aligned with
 * the live negative inventory balance. Oldest first, except that the layers of the
 * sale being taken back (ownSaleVoucherId) go before any other.
 */
export async function releaseResolvedNegativeLayers(
  tx: DbTransaction,
  { companyId, locationId, stockItemId }: InventoryScope,
  quantityToRelease: Decimal,
  ownSaleVoucherId?: number
): Promise<void> {
  if (quantityToRelease.lte(QTY_EPSILON)) return;

  const result = await tx.execute(sql`
    SELECT id, qty
    FROM inventory_negative_layers
    WHERE company_id = ${companyId}
      AND location_id = ${locationId}
      AND stock_item_id = ${stockItemId}
    ORDER BY
      CASE WHEN source_voucher_type = 'pos-sale' AND source_voucher_id = ${ownSaleVoucherId ?? null}::int THEN 0 ELSE 1 END,
      id ASC
    FOR UPDATE
  `);

  let remaining = quantityToRelease;
  for (const layer of resultRows<NegativeLayerRow>(result)) {
    if (remaining.lte(QTY_EPSILON)) break;

    const layerQty = Decimal.max(toInventoryDecimal(layer.qty), ZERO);
    const consume = Decimal.min(layerQty, remaining);
    const layerRemainder = layerQty.minus(consume);
    remaining = remaining.minus(consume);

    if (layerRemainder.lt(QTY_EPSILON)) {
      await tx.execute(sql`DELETE FROM inventory_negative_layers WHERE id = ${layer.id}`);
    } else {
      await tx.execute(sql`
        UPDATE inventory_negative_layers
        SET qty = ${layerRemainder.toFixed(QTY_DP)}, updated_at = NOW()
        WHERE id = ${layer.id}
      `);
    }
  }
}
