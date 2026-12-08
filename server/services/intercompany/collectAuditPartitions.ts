import { checkpointCutoverAudit } from "./cutoverAuditResources";

/** Keyset partitions must be read on one repeatable-read/serializable transaction.
 * No partial result is returned if the cursor, ordering or total limit is invalid.
 * Other evidence sets retain their original 50,000-row fail-closed limit.
 */
export const AUDIT_PAGE_SIZE = 5000;
export const LARGE_AUDIT_MAX_ROWS = 200000;

export async function collectAuditPartitions<T>(
  name: string,
  read: (after: number, size: number) => Promise<readonly T[]>,
  rowId: (row: T) => number,
  maxRows = LARGE_AUDIT_MAX_ROWS,
  pageSize = AUDIT_PAGE_SIZE
): Promise<T[]> {
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > AUDIT_PAGE_SIZE ||
      !Number.isSafeInteger(maxRows) || maxRows < 1 || maxRows > LARGE_AUDIT_MAX_ROWS)
    throw new Error("Invalid audit partition bounds");
  const all: T[] = [];
  let after = 0;
  for (;;) {
    // Read at most one extra row after the total cap to distinguish an exact
    // fit from an incomplete result. Never silently truncate the manifest.
    const size = Math.min(pageSize, maxRows - all.length + 1);
    checkpointCutoverAudit();
    const page = await read(after, size);
    checkpointCutoverAudit();
    if (page.length > size) throw new Error("Oversized audit partition: " + name);
    for (const row of page) {
      const id = rowId(row);
      if (!Number.isSafeInteger(id) || id <= after) throw new Error("Unordered or repeated audit row: " + name);
      if (all.length === maxRows) throw new Error("Evidence limit exceeded for " + name + "; no partial manifest may be approved");
      all.push(row);
      after = id;
    }
    if (page.length < size) return all;
  }
}
