/** Extract the numeric suffix of each auto-format PO number and find the highest (0 when none). */
export function highestPoSequence(rows: { poNumber: string }[], prefix: string): number {
  let maxSeq = 0;
  for (const { poNumber } of rows) {
    const suffix = poNumber.slice(prefix.length);
    const n = parseInt(suffix, 10);
    if (!isNaN(n) && n > maxSeq) maxSeq = n;
  }
  return maxSeq;
}
