// The item and source location of a saved stock line. The voucher names both itself; the lists
// this browser holds can be older than the item, so they are not enough on their own.

interface SavedStockLine {
  stockItemId: number;
  sourceLocationId?: number | null;
  stockItemName?: string;
  stockItemCode?: string;
  sourceLocationName?: string;
}

/** The saved item's name and code, from the item list or else from the voucher's own lines. */
export function savedStockItem(
  line: SavedStockLine,
  stockItems: { id: number; name: string; code: string }[],
  voucherLines: SavedStockLine[] | undefined
) {
  const listed = stockItems.find((item) => item.id === line.stockItemId);
  const named = voucherLines?.find((other) => other.stockItemId === line.stockItemId);
  return {
    stockItemId: line.stockItemId || 0,
    stockItemCode: listed?.code || named?.stockItemCode || "",
    stockItemName: listed?.name || named?.stockItemName || "",
  };
}

/** The saved source location, from the location list or else from the voucher's own lines. */
export function savedSourceLocation(
  line: SavedStockLine,
  locations: { id: number; name: string }[],
  voucherLines: SavedStockLine[] | undefined
) {
  const { sourceLocationId } = line;
  const listed = locations.find((location) => location.id === sourceLocationId);
  const named = voucherLines?.find((other) => other.sourceLocationId === sourceLocationId);
  return {
    sourceLocationId: sourceLocationId || 0,
    sourceLocationName: listed?.name || named?.sourceLocationName || "",
  };
}
