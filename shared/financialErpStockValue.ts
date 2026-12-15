import Decimal from "decimal.js";

/** Financial ERP inventory includes negative provisional issues so a later receipt
 * does not create fictitious profit. The physical stock valuation still lists
 * only actual positive stock. Wrong-sign/empty-row residues are not assets. */
export function financialErpStockValue(valuation: { total: string; excluded: { shortageValue: string } }): number {
  return new Decimal(valuation.total)
    .plus(valuation.excluded.shortageValue)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    .toNumber();
}

/** Row contribution to financial ERP stock, at its saved value. Wrong-sign
 * residues and factory mirrors are not valued twice or made into assets. */
export function financialErpStockRowValue(
  quantity: Decimal.Value | null | undefined,
  totalValue: Decimal.Value | null | undefined,
  isFactoryMirror = false
): Decimal {
  const qty = new Decimal(quantity ?? 0);
  const value = new Decimal(totalValue ?? 0);
  return !isFactoryMirror && ((qty.gt(0) && value.gt(0)) || (qty.lt(0) && value.lt(0))) ? value : new Decimal(0);
}

/** Total of report rows, rounded only at the currency boundary. */
export function sumFinancialInventoryRows(rows: readonly { totalValue: number }[]): number {
  return rows
    .reduce((sum, row) => sum.plus(row.totalValue), new Decimal(0))
    .toDecimalPlaces(2)
    .toNumber();
}
