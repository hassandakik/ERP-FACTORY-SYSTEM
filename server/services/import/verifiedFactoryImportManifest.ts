/**
 * Pin the stock identities resolved by the server to the exact exported article
 * rows. Distinct Factory codes cannot silently collapse into one ERP item.
 * Money values come from the original verified export, never browser IDs.
 */
export interface VerifiedFactoryLine {
  articleCode: string;
  stockItemId: number;
  quantity: number;
  rate: string;
  lineTotal: string;
}

export interface VerifiedFactoryImportManifest {
  version: 1;
  lines: VerifiedFactoryLine[];
  goodsTotal: string;
  chargesTotal: string;
  invoiceTotal: string;
  charges: Record<"freight" | "surcharge" | "fumigation" | "discount" | "documentCharges", string>;
}

export function pinVerifiedFactoryImportLines(
  source: readonly Omit<VerifiedFactoryLine, "stockItemId">[],
  requested: readonly { barcode: string }[],
  resolved: readonly { index: number; stockItemId: number }[]
): VerifiedFactoryLine[] | null {
  if (!source.length || source.length !== requested.length || source.length !== resolved.length) return null;
  const byCode = new Map(source.map((row) => [row.articleCode, row]));
  if (byCode.size !== source.length) return null;
  const indices = new Set<number>();
  const ids = new Set<number>();
  const result: VerifiedFactoryLine[] = [];
  for (const row of resolved) {
    if (
      !Number.isSafeInteger(row.index) ||
      row.index < 0 ||
      row.index >= requested.length ||
      indices.has(row.index) ||
      !Number.isSafeInteger(row.stockItemId) ||
      row.stockItemId <= 0 ||
      ids.has(row.stockItemId)
    )
      return null;
    const line = byCode.get(requested[row.index].barcode);
    if (!line) return null;
    indices.add(row.index);
    ids.add(row.stockItemId);
    byCode.delete(line.articleCode);
    result.push({ ...line, stockItemId: row.stockItemId });
  }
  return byCode.size === 0 ? result.sort((a, b) => a.stockItemId - b.stockItemId) : null;
}
