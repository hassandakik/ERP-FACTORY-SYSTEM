interface TransferLine {
  stockItemId: number;
  sourceLocationId: number;
}

/**
 * The quantity a typed value means. While editing a saved transfer the value is a change to the
 * saved quantity ("-1 to reduce, 2 to add"); on a new one it is the quantity. Null when it is not a number.
 */
export function typedTransferQuantity(raw: string, line: TransferLine, savedItems: unknown): string | null {
  const delta = parseFloat(raw.startsWith("+") ? raw.slice(1) : raw);
  if (isNaN(delta)) return null;
  if (!savedItems) return Math.max(0, delta).toString();
  const saved = (savedItems as (TransferLine & { quantity: string })[]).find(
    (item) => item.stockItemId === line.stockItemId && item.sourceLocationId === line.sourceLocationId
  );
  return Math.max(0, (saved ? parseFloat(saved.quantity) || 0 : 0) + delta).toString();
}
