export function collectMovementItemIds(
  evidenceAfterDate: { stockItemId: number | null; quantityDelta: string | null; valueDelta: string }[],
  seedStockItemIds: Set<number>
) {
  for (const movement of evidenceAfterDate) {
    if (movement.stockItemId !== null) seedStockItemIds.add(movement.stockItemId);
  }
}
