/** Request-local indexes preserve source order and the original ownership rules.
 * Null/undefined party IDs have no supplier owner. A self-transfer occurs once
 * in its supplier bucket, so both directional legs are still computed by the caller.
 */
export function indexSupplierRows<T>(rows: readonly T[], key: (row: T) => number | null | undefined) {
  const index = new Map<number, T[]>();
  for (const row of rows) {
    const id = key(row);
    if (id == null) continue;
    const bucket = index.get(id);
    if (bucket) bucket.push(row);
    else index.set(id, [row]);
  }
  return index;
}

export function indexSupplierTransfers<T extends { fromSupplierId: number | null; toSupplierId: number | null }>(
  transfers: readonly T[]
) {
  const index = new Map<number, T[]>();
  for (const row of transfers) {
    const ids = row.fromSupplierId === row.toSupplierId
      ? [row.fromSupplierId]
      : [row.fromSupplierId, row.toSupplierId];
    for (const id of ids) {
      if (id == null) continue;
      const bucket = index.get(id);
      if (bucket) bucket.push(row);
      else index.set(id, [row]);
    }
  }
  return index;
}
