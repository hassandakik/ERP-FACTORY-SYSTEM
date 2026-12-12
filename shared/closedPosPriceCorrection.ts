import Decimal from "decimal.js";

const Money = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export const CLOSED_POS_PRICE_SOURCE = "erp-closed-pos-price";
export const CLOSED_POS_PRICE_MODULE = "ERP_POS_CORRECTION";

export type ClosedPosOriginalLine = {
  id: number;
  stockItemId: number;
  quantity: string;
  sellingPrice: string;
  totalSales: string;
};
export type ClosedPosPriceEvidence = {
  voucherId: number;
  stockItemId: number;
  sellingPrice: string;
  totalSales: string;
};
export type ClosedPosRequestedLine = { id?: unknown; stockItemId: unknown; quantity: unknown; sellingPrice: unknown };
export type ClosedPosPriceLine = {
  id: number;
  stockItemId: number;
  quantity: string;
  sellingPrice: string;
  totalSales: string;
};
export type ClosedPosPriceState = { revision: number; lines: ClosedPosPriceLine[]; total: string };
export class ClosedPosPriceError extends Error {}

function numeric(value: unknown, field: string, positive = false): Decimal {
  let x: Decimal;
  try {
    if (typeof value !== "string" && typeof value !== "number") throw Error();
    x = new Money(value);
  } catch {
    throw new ClosedPosPriceError("Invalid " + field);
  }
  if (!x.isFinite() || (positive && !x.gt(0))) throw new ClosedPosPriceError("Invalid " + field);
  return x;
}
const cents = (value: Decimal) => value.toDecimalPlaces(2).toFixed(2);
const rate = (value: Decimal) => value.toDecimalPlaces(6).toFixed(6);

/** Historical voucher rows stay immutable. Each correction has a signed revenue
 * delta and zero stock quantity/cost. One original row per stock item is
 * required so every later correction has an unambiguous owner. */
export function buildClosedPosPriceState(
  original: readonly ClosedPosOriginalLine[],
  evidence: readonly ClosedPosPriceEvidence[]
): ClosedPosPriceState {
  const byStock = new Map<number, ClosedPosPriceLine>();
  for (const row of original) {
    if (byStock.has(row.stockItemId))
      throw new ClosedPosPriceError("Repeated stock item: use reviewed reversal and repost");
    const quantity = numeric(row.quantity, "original quantity", true);
    const price = numeric(row.sellingPrice, "original price", true);
    const total = numeric(row.totalSales, "original total");
    if (!total.gt(0)) throw new ClosedPosPriceError("Original sale total must be positive");
    byStock.set(row.stockItemId, {
      id: row.id,
      stockItemId: row.stockItemId,
      quantity: quantity.toFixed(),
      sellingPrice: rate(price),
      totalSales: cents(total),
    });
  }
  if (!byStock.size) throw new ClosedPosPriceError("No original sale lines");
  let revision = 0;
  const seen = new Set<string>();
  for (const row of [...evidence].sort((a, b) => a.voucherId - b.voucherId)) {
    const line = byStock.get(row.stockItemId);
    const key = row.voucherId + ":" + row.stockItemId;
    if (!line || seen.has(key)) throw new ClosedPosPriceError("Ambiguous correction history");
    seen.add(key);
    line.sellingPrice = rate(numeric(row.sellingPrice, "corrected price", true));
    const total = numeric(line.totalSales, "current total").plus(numeric(row.totalSales, "correction delta"));
    if (!total.gt(0)) throw new ClosedPosPriceError("Invalid corrected sale total");
    line.totalSales = cents(total);
    revision = Math.max(revision, row.voucherId);
  }
  const lines = [...byStock.values()];
  return { revision, lines, total: cents(lines.reduce((sum, line) => sum.plus(line.totalSales), new Money(0))) };
}

/** The requested row must name a remaining original stock item with the same
 * quantity; the matched line is removed so it cannot be claimed twice. */
function takeUnchangedQuantityLine(byStock: Map<number, ClosedPosPriceLine>, row: ClosedPosRequestedLine) {
  const id = Number(row.stockItemId);
  const previous = byStock.get(id);
  if (
    !previous ||
    (row.id != null && Number(row.id) !== previous.id) ||
    !numeric(row.quantity, "quantity", true).eq(previous.quantity)
  ) {
    throw new ClosedPosPriceError("Stock-changing edits require reviewed reversal and repost");
  }
  byStock.delete(id);
  return previous;
}

/** Compute an absolute desired price against the latest corrected state,
 * not against the immutable original. A retry is a zero delta. */
export function planClosedPosPriceCorrection(state: ClosedPosPriceState, requested: readonly ClosedPosRequestedLine[]) {
  if (requested.length !== state.lines.length)
    throw new ClosedPosPriceError("Stock-changing edits require reviewed reversal and repost");
  const byStock = new Map(state.lines.map((line) => [line.stockItemId, line]));
  const deltas: Array<ClosedPosPriceLine & { delta: string }> = [];
  for (const row of requested) {
    const previous = takeUnchangedQuantityLine(byStock, row);
    const price = rate(numeric(row.sellingPrice, "selling price", true));
    if (new Money(price).lte(0)) throw new ClosedPosPriceError("Selling price rounds to zero");
    // Retain the exact historical booked cents when the price is unchanged.
    const total =
      price === previous.sellingPrice ? previous.totalSales : cents(new Money(previous.quantity).times(price));
    const delta = cents(new Money(total).minus(previous.totalSales));
    if (!new Money(delta).isZero()) deltas.push({ ...previous, sellingPrice: price, totalSales: total, delta });
  }
  const delta = cents(deltas.reduce((sum, line) => sum.plus(line.delta), new Money(0)));
  if (deltas.length && new Money(delta).isZero())
    throw new ClosedPosPriceError("Offsetting item price changes need an item-level reviewed correction");
  return { delta, deltas, total: cents(new Money(state.total).plus(delta)) };
}
