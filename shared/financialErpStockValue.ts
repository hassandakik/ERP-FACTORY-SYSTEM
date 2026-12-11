import Decimal from "decimal.js";

/** Financial ERP inventory includes negative provisional issues so a later receipt
 * does not create fictitious profit. The physical stock valuation still lists
 * only actual positive stock. Wrong-sign/empty-row residues are not assets. */
export function financialErpStockValue(valuation: {
  total: string;
  excluded: { shortageValue: string };
}): number {
  return new Decimal(valuation.total).plus(valuation.excluded.shortageValue)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}
