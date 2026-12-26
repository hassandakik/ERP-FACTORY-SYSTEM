import type Decimal from "decimal.js";

/** What an import preview says when a sale would empty a location's stock or take it below zero. */
export function remainingStockWarning(
  item: { name: string; uom: string | null },
  current: Decimal,
  selling: Decimal
): { row: string; summary: string } | null {
  const remaining = current.minus(selling);
  if (remaining.gt(0)) return null;
  const amounts = `Current: ${current.toFixed(2)}, Selling: ${selling.toFixed(2)}`;
  if (remaining.isZero()) {
    return {
      row: "Stock will reach zero",
      summary: `${item.name}: Stock will reach zero (${amounts} ${item.uom})`,
    };
  }
  const left = `${remaining.toFixed(2)} ${item.uom}`;
  return {
    row: `Stock will go negative (${left})`,
    summary: `${item.name}: Stock will go negative (${amounts}, Remaining: ${left})`,
  };
}

/** Puts the warning, if any, on the previewed row and in the preview's list. */
export function noteRemainingStockWarning(
  preview: { row: { warning?: unknown }; warnings: string[] },
  ...sale: Parameters<typeof remainingStockWarning>
): void {
  const warning = remainingStockWarning(...sale);
  if (!warning) return;
  preview.row.warning = warning.row;
  preview.warnings.push(warning.summary);
}
