/** A quantity-only server response must not create facets over redacted monetary zeros. */
export function permittedStockHistoryFilterColumns<T extends { id: string }>(
  columns: readonly T[],
  costVisible: boolean | undefined,
  financialFieldIds: readonly string[]
): readonly T[] {
  if (costVisible !== false) return columns;
  const financial = new Set(financialFieldIds);
  return columns.filter((column) => !financial.has(column.id));
}
