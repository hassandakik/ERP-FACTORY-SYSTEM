/**
 * Stock history for a sale whose cost changed when it was posted again.
 *
 * A sale's stock history records what it took out and at which cost, and the
 * scheduled accounting reconciliation compares that value with the cost on the
 * sale's lines. A sale posted again after its container was re-offloaded takes
 * the new cost, so its history is corrected the way an edited sale's is: the
 * old issue is added back at the old cost and issued again at the new one. The
 * quantity in the history does not change.
 */
import type Decimal from "decimal.js";
import { and, eq, inArray, sql } from "drizzle-orm";
import { canonicalStockMovements, salesItems } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import {
  addInventoryValues,
  divideInventoryValues,
  inventoryQuantity,
  inventoryUnitCost,
  toInventoryDecimal,
} from "../../../lib/inventoryMath";
import { nextCanonicalSourceRevision } from "../../inventory/canonicalSourceRevision";
import { createDatabaseStockMovementAdapter } from "../../inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../../inventory/stockMovementIntegrityService";

const canonicalStockMovementAdapter = createDatabaseStockMovementAdapter();

/** The sources a sale's own issues are recorded under; the accounting reconciliation reads the same ones. */
const SALE_ISSUE_SOURCE_TYPES = ["pos-sale", "pos-import", "credit-sales-import"];

/** Below half a cent the recorded value already agrees with the sale's lines. */
const AGREEMENT = "0.005";

export interface SaleCostRestatement {
  companyId: number;
  voucherId: number;
  locationId: number;
}

type Totals = { quantity: Decimal; value: Decimal };

/** What the sale's lines say each stock item took out, and what it cost. */
async function soldByItemTx(tx: DbTransaction, voucherId: number): Promise<Map<number, Totals>> {
  const lines = await tx.select().from(salesItems).where(eq(salesItems.voucherId, voucherId));
  const sold = new Map<number, Totals>();
  for (const line of lines) {
    const current = sold.get(line.stockItemId);
    sold.set(line.stockItemId, {
      quantity: addInventoryValues(current?.quantity, toInventoryDecimal(line.quantity).abs()),
      value: addInventoryValues(current?.value, line.totalCost),
    });
  }
  return sold;
}

/** What the sale's stock history says each stock item took out (as positive numbers), and at which value. */
async function recordedByItemTx(tx: DbTransaction, sale: SaleCostRestatement): Promise<Map<number, Totals>> {
  const rows = await tx
    .select({
      stockItemId: canonicalStockMovements.stockItemId,
      quantity: sql<string>`COALESCE(SUM(${canonicalStockMovements.quantityDelta}), 0)::text`,
      value: sql<string>`COALESCE(SUM(${canonicalStockMovements.quantityDelta} * ${canonicalStockMovements.unitCost}), 0)::text`,
    })
    .from(canonicalStockMovements)
    .where(
      and(
        eq(canonicalStockMovements.companyId, sale.companyId),
        eq(canonicalStockMovements.sourceId, String(sale.voucherId)),
        inArray(canonicalStockMovements.sourceType, SALE_ISSUE_SOURCE_TYPES)
      )
    )
    .groupBy(canonicalStockMovements.stockItemId);
  return new Map(
    rows.map((row) => [
      row.stockItemId,
      { quantity: toInventoryDecimal(row.quantity).negated(), value: toInventoryDecimal(row.value).negated() },
    ])
  );
}

/**
 * Corrects the recorded cost of every stock item of the sale whose lines now
 * carry another cost. A sale with no stock history (imported before the history
 * was kept), or whose recorded quantity is not the quantity sold, is left as it
 * is: a correction would add history that was never there.
 */
export async function restateSaleCostEvidenceTx(tx: DbTransaction, sale: SaleCostRestatement): Promise<void> {
  const sold = await soldByItemTx(tx, sale.voucherId);
  const recorded = await recordedByItemTx(tx, sale);
  const revision = await nextCanonicalSourceRevision(tx, sale.companyId, "pos-sale", String(sale.voucherId));
  const occurredAt = new Date().toISOString();

  for (const [stockItemId, lines] of sold) {
    const history = recorded.get(stockItemId);
    if (!history || lines.quantity.isZero() || !history.quantity.equals(lines.quantity)) continue;
    if (history.value.minus(lines.value).abs().lt(AGREEMENT)) continue;

    const post = (phase: "reverse" | "issue", value: Decimal) =>
      postStockMovementTx(
        tx,
        {
          companyId: sale.companyId,
          stockItemId,
          kind: phase === "reverse" ? "receipt" : "issue",
          quantity: inventoryQuantity(lines.quantity),
          unitCost: inventoryUnitCost(divideInventoryValues(value.isNegative() ? 0 : value, lines.quantity)),
          toLocationId: phase === "reverse" ? sale.locationId : undefined,
          fromLocationId: phase === "issue" ? sale.locationId : undefined,
          occurredAt,
          source: {
            sourceType: "pos-sale",
            sourceId: String(sale.voucherId),
            idempotencyKey: `pos-sale:${sale.voucherId}:rev${revision}:recost-${phase}:${stockItemId}`,
          },
          allowNegativeStock: true,
        },
        canonicalStockMovementAdapter
      );
    await post("reverse", history.value);
    await post("issue", lines.value);
  }
}
