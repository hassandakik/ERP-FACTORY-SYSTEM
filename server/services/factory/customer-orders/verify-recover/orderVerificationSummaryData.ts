export function indexLoadingRows(
  loadingRows: { articleCode: string | null; count: number | null; total_weight: string | null }[],
  stockQtyMap: Record<string, number>,
  stockWeightMap: Record<string, number>
) {
  for (const r of loadingRows) {
    if (r.articleCode && stockQtyMap[r.articleCode] !== undefined) {
      stockQtyMap[r.articleCode] = Math.max(0, stockQtyMap[r.articleCode] - Number(r.count));
      stockWeightMap[r.articleCode] = Math.max(0, (stockWeightMap[r.articleCode] ?? 0) - Number(r.total_weight ?? 0));
    }
  }
}

export function indexStockRows(
  inStockRows: { articleCode: string | null; count: number | null; total_weight: string | null }[],
  stockQtyMap: Record<string, number>,
  stockWeightMap: Record<string, number>
) {
  for (const r of inStockRows) {
    if (r.articleCode) {
      stockQtyMap[r.articleCode] = Number(r.count);
      stockWeightMap[r.articleCode] = Number(r.total_weight ?? 0);
    }
  }
}
