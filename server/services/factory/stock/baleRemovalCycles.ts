import { and, eq, inArray } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { canonicalStockMovements } from "../../inventory/canonicalStockMovementTables";

type Movement = typeof canonicalStockMovements.$inferSelect;

/** Called under the company queue lock and the bale row lock. A removal is
 * closed only by its own exact, correctly scoped positive re-entry movement. */
export async function inspectBaleRemovalCyclesTx(tx: DbTransaction, companyId: number, baleId: number) {
  const removals = await tx
    .select()
    .from(canonicalStockMovements)
    .where(
      and(
        eq(canonicalStockMovements.companyId, companyId),
        eq(canonicalStockMovements.sourceType, "factory_bale_removal"),
        eq(canonicalStockMovements.sourceId, String(baleId))
      )
    )
    .for("update");
  if (!removals.length) return { removals, open: [] as Movement[], valid: true };
  const reversals = await tx
    .select()
    .from(canonicalStockMovements)
    .where(
      and(
        eq(canonicalStockMovements.companyId, companyId),
        inArray(
          canonicalStockMovements.reversalOfMovementId,
          removals.map((row) => row.id)
        )
      )
    )
    .for("update");
  const open: Movement[] = [];
  let valid = true;
  for (const removal of removals) {
    if (Number(removal.quantityDelta) !== -1 || removal.reversalOfMovementId != null) valid = false;
    const matching = reversals.filter((row) => row.reversalOfMovementId === removal.id);
    if (!matching.length) {
      open.push(removal);
      continue;
    }
    if (
      matching.length !== 1 ||
      matching.some(
        (row) =>
          row.sourceType !== "factory_bale_reentry" ||
          row.sourceId !== String(baleId) ||
          row.locationId !== removal.locationId ||
          row.stockItemId !== removal.stockItemId ||
          Number(row.quantityDelta) !== 1 ||
          Number(row.unitCost) !== Number(removal.unitCost)
      )
    )
      valid = false;
  }
  return { removals, open, valid };
}

export const baleRemovalKey = (companyId: number, baleId: number, deletionId?: number) =>
  `factory-bale-removal:${companyId}:${baleId}${deletionId == null ? "" : `:cycle:${deletionId}`}`;
