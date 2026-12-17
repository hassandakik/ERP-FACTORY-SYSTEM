import { MoneyDecimal } from "../../lib/money";

export type LinkedReceiptDownstreamMovement = {
  stockItemId: number;
  receiptMovementId: number;
  id: number;
  reversalOfMovementId: number | null;
  quantityDelta: string;
  unitCost: string;
  movementKind: string;
  sourceType: string;
  sourceId: string;
  date: string;
};

type Input = {
  receiptId: number;
  businessDay: string;
};

/**
 * A same-day periodic receipt may have later stock history only when every
 * non-lifecycle adjustment is paired with its exact canonical inverse.
 *
 * This deliberately does not accept sales, transfers, receipts, arbitrary
 * adjustments, cross-day activity, or merely equal closing balances. The
 * caller separately proves that the locked inventory image is still exactly
 * the original receipt image before removing the receipt.
 */
export function assertReversedLinkedReceiptDownstreamActivity(
  movements: readonly LinkedReceiptDownstreamMovement[],
  input: Input
) {
  const byId = new Map<number, LinkedReceiptDownstreamMovement>();
  for (const movement of movements) {
    if (
      !Number.isSafeInteger(movement.stockItemId) ||
      movement.stockItemId <= 0 ||
      !Number.isSafeInteger(movement.receiptMovementId) ||
      movement.receiptMovementId <= 0 ||
      !Number.isSafeInteger(movement.id) ||
      movement.id <= movement.receiptMovementId ||
      byId.has(movement.id)
    ) {
      throw new Error("Downstream stock movement identities are invalid");
    }
    byId.set(movement.id, movement);
  }

  const paired = new Set<number>();
  const isOwnHold = (movement: LinkedReceiptDownstreamMovement) =>
    movement.reversalOfMovementId === null &&
    movement.movementKind === "adjustment" &&
    movement.sourceId === String(input.receiptId) &&
    movement.date === input.businessDay &&
    (movement.sourceType === "intercompany-periodic-stock-hold" ||
      movement.sourceType === "intercompany-periodic-stock-hold-restore");

  const exactInverse = (
    original: LinkedReceiptDownstreamMovement,
    inverse: LinkedReceiptDownstreamMovement
  ) =>
    original.id < inverse.id &&
    original.reversalOfMovementId === null &&
    inverse.reversalOfMovementId === original.id &&
    original.stockItemId === inverse.stockItemId &&
    original.receiptMovementId === inverse.receiptMovementId &&
    original.date === input.businessDay &&
    inverse.date === input.businessDay &&
    original.movementKind === "adjustment" &&
    inverse.movementKind === "reversal" &&
    new MoneyDecimal(original.quantityDelta).plus(inverse.quantityDelta).isZero() &&
    new MoneyDecimal(original.unitCost).eq(inverse.unitCost);

  for (const movement of movements) {
    if (paired.has(movement.id)) continue;
    if (isOwnHold(movement)) {
      paired.add(movement.id);
      continue;
    }

    const original =
      movement.reversalOfMovementId === null
        ? movement
        : byId.get(movement.reversalOfMovementId);
    if (!original || original.reversalOfMovementId !== null) {
      throw new Error("Downstream stock activity is not an exact reversible adjustment");
    }
    const inverses = movements.filter((candidate) => candidate.reversalOfMovementId === original.id);
    if (inverses.length !== 1 || !exactInverse(original, inverses[0])) {
      throw new Error("Downstream stock activity is not fully reversed at its original cost");
    }
    paired.add(original.id);
    paired.add(inverses[0].id);
  }

  if (paired.size !== movements.length) {
    throw new Error("Downstream stock activity contains an unpaired movement");
  }
}
