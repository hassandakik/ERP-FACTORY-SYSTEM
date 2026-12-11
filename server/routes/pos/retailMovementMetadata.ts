/** Allocation evidence is used to restore exact costs. The ordinary movement and
 * transfer listings need the event and its locations, not the underlying piece ledger. */
export function retailMovementMetadata(value: Record<string, unknown> | null) {
  const metadata = { ...value };
  delete metadata.sackStock;
  delete metadata.sackAllocation;
  delete metadata.sackReturnAllocation;
  if (metadata.sackId != null) {
    delete metadata.ranges;
    delete metadata.baseValue;
  }
  return metadata;
}
