import Decimal from "decimal.js";
import { ClosedPosPriceError } from "./closedPosPriceCorrection";
const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export type ClosedSaleLine = {
  id: number;
  stockItemId: number;
  quantity: string;
  sellingPrice: string;
  totalSales: string;
  totalCost: string;
  valueMoved: string | null;
  stockItemName?: string;
  stockItemCode?: string;
};
export type ClosedSaleDelta = ClosedSaleLine & { voucherId: number };
export type DesiredSaleLine = { id?: unknown; stockItemId: unknown; quantity: unknown; sellingPrice: unknown };
export type ClosedSaleState = { revision: number; lines: ClosedSaleLine[]; total: string; cancelled: boolean };
const cents = (x: Decimal) => x.toDecimalPlaces(2).toFixed(2);
function dec(x: unknown, field: string): Decimal {
  try {
    if (typeof x !== "string" && typeof x !== "number") throw Error();
    const d = new D(x);
    if (!d.isFinite()) throw Error();
    return d;
  } catch {
    throw new ClosedPosPriceError("Invalid " + field);
  }
}
function validId(value: unknown) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n <= 0) throw new ClosedPosPriceError("Invalid stock item");
  return n;
}
/** Reconstruct the latest economic sale, never the historical document. Signed
 * correction lines are posted in open periods. ValueMoved stays null on an old
 * sale without exact relief evidence; it cannot be used for a stock correction. */
export function buildClosedSaleState(
  original: readonly ClosedSaleLine[],
  evidence: readonly ClosedSaleDelta[]
): ClosedSaleState {
  const map = new Map<number, ClosedSaleLine>();
  let revision = 0;
  for (const l of original) {
    if (
      map.has(l.stockItemId) ||
      !dec(l.quantity, "original quantity").gt(0) ||
      !dec(l.totalSales, "original revenue").gt(0)
    )
      throw new ClosedPosPriceError("Ambiguous original sale");
    map.set(l.stockItemId, { ...l });
  }
  if (!map.size) throw new ClosedPosPriceError("No original sale lines");
  const seen = new Set<string>();
  for (const l of [...evidence].sort((a, b) => a.voucherId - b.voucherId || a.id - b.id)) {
    const key = l.voucherId + ":" + l.stockItemId;
    if (seen.has(key)) throw new ClosedPosPriceError("Repeated correction item");
    seen.add(key);
    const prev = map.get(l.stockItemId);
    const qty = dec(prev?.quantity ?? "0", "quantity").plus(dec(l.quantity, "quantity delta"));
    const sales = dec(prev?.totalSales ?? "0", "sales").plus(dec(l.totalSales, "sales delta"));
    const cost = dec(prev?.totalCost ?? "0", "cost").plus(dec(l.totalCost, "cost delta"));
    let relief: string | null = null;
    if (prev?.valueMoved === null) {
      if (!dec(l.quantity, "quantity delta").isZero() || !dec(l.valueMoved ?? "0", "relief").isZero())
        throw new ClosedPosPriceError("Legacy cost must be reviewed before stock correction");
    } else {
      if (l.valueMoved === null) throw new ClosedPosPriceError("Missing exact correction cost");
      relief = cents(dec(prev?.valueMoved ?? "0", "relief").plus(dec(l.valueMoved, "relief delta")));
    }
    if (qty.lt(0) || sales.lt(0)) throw new ClosedPosPriceError("Correction would over-reverse the sale");
    if (qty.isZero()) {
      if (!sales.isZero() || !cost.isZero() || relief === null || !dec(relief, "relief").isZero())
        throw new ClosedPosPriceError("A cancelled item retains financial value");
      map.delete(l.stockItemId);
    } else {
      if (!sales.gt(0)) throw new ClosedPosPriceError("Active corrected sale item must have positive revenue");
      map.set(l.stockItemId, {
        id: prev?.id ?? l.id,
        stockItemId: l.stockItemId,
        quantity: qty.toFixed(3),
        sellingPrice: dec(l.sellingPrice, "price").toFixed(6),
        totalSales: cents(sales),
        totalCost: cents(cost),
        valueMoved: relief,
        stockItemName: l.stockItemName ?? prev?.stockItemName,
        stockItemCode: l.stockItemCode ?? prev?.stockItemCode,
      });
    }
    revision = Math.max(revision, l.voucherId);
  }
  const lines = [...map.values()].sort((a, b) => a.stockItemId - b.stockItemId);
  return {
    revision,
    lines,
    total: cents(lines.reduce((sum, l) => sum.plus(l.totalSales), new D(0))),
    cancelled: lines.length === 0,
  };
}

export type ClosedSalePlanLine = {
  stockItemId: number;
  previous: ClosedSaleLine | undefined;
  quantity: string;
  sellingPrice: string;
  totalSales: string;
  quantityDelta: string;
  revenueDelta: string;
};
/** The server computes the desired state from quantities and rates. Cost is
 * assigned only after locked inventory valuation, not from client input. */
export function planClosedSaleCorrection(
  state: ClosedSaleState,
  requested: readonly DesiredSaleLine[]
): { lines: ClosedSalePlanLine[]; total: string; delta: string; changed: boolean } {
  if (state.cancelled && requested.length)
    throw new ClosedPosPriceError("Cancelled sale cannot be edited; post a new sale");
  const old = new Map(state.lines.map((l) => [l.stockItemId, l]));
  const desired = new Map<number, { quantity: Decimal; price: Decimal }>();
  for (const l of requested) {
    const id = validId(l.stockItemId);
    if (desired.has(id)) throw new ClosedPosPriceError("Duplicate stock item in corrected sale");
    const prev = old.get(id);
    if (l.id != null && prev && Number(l.id) !== prev.id) throw new ClosedPosPriceError("Reload the corrected sale");
    const q = dec(l.quantity, "quantity"),
      p = dec(l.sellingPrice, "selling price");
    if (!q.gt(0) || !p.gt(0) || !q.eq(q.toDecimalPlaces(3)) || !p.eq(p.toDecimalPlaces(6)))
      throw new ClosedPosPriceError("Quantity or price has an invalid value or precision");
    desired.set(id, { quantity: q, price: p });
  }
  const ids = [...new Set([...old.keys(), ...desired.keys()])].sort((a, b) => a - b);
  const lines = ids.map((stockItemId) => {
    const previous = old.get(stockItemId),
      next = desired.get(stockItemId);
    const qty = next?.quantity ?? new D(0),
      price = next?.price ?? dec(previous?.sellingPrice ?? "0", "price");
    const prevQty = dec(previous?.quantity ?? "0", "quantity"),
      prevSales = dec(previous?.totalSales ?? "0", "revenue");
    const total =
      previous && qty.eq(prevQty) && price.eq(previous.sellingPrice) ? prevSales : qty.times(price).toDecimalPlaces(2);
    if (qty.gt(0) && !total.gt(0)) throw new ClosedPosPriceError("Corrected item total rounds to zero");
    return {
      stockItemId,
      previous,
      quantity: qty.toFixed(3),
      sellingPrice: price.toFixed(6),
      totalSales: cents(total),
      quantityDelta: qty.minus(prevQty).toFixed(3),
      revenueDelta: cents(total.minus(prevSales)),
    };
  });
  const total = lines.reduce((sum, l) => sum.plus(l.totalSales), new D(0));
  return {
    lines,
    total: cents(total),
    delta: cents(total.minus(state.total)),
    changed: lines.some((l) => !dec(l.quantityDelta, "quantity").isZero() || !dec(l.revenueDelta, "revenue").isZero()),
  };
}
/** Partial return uses the exact previously recorded cost, proportionally.
 * Full return takes the remaining cents, preventing repeated-return drift. */
export function closedSaleReturnValue(quantity: string, oldQuantity: string, oldCost: string): string {
  const q = dec(quantity, "return quantity"),
    old = dec(oldQuantity, "sold quantity"),
    cost = dec(oldCost, "historical cost");
  if (!old.gt(0) || !q.gt(0) || q.gt(old) || cost.lt(0))
    throw new ClosedPosPriceError("Historical stock cost requires review");
  return cents(q.eq(old) ? cost : cost.times(q).dividedBy(old));
}
