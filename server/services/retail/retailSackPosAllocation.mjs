import { stockValue12 } from "./retailSackReceiptProjection.mjs";
/** Exact allocation for tracked POS stock. Pure helpers: no database or journal writes. */
const S = 1000000n;
const CENT12 = 10000000000n;
const MAX = 10n ** 20n - 1n;
const micros = (s) => {
  if (typeof s !== "string" || !/^\d{1,14}(?:\.\d{1,6})?$/.test(s)) throw Error("Invalid stock decimal");
  const [w, f = ""] = s.split(".");
  return BigInt(w) * S + BigInt(f.padEnd(6, "0"));
};
const fixed = (n, scale = 6) => {
  const d = 10n ** BigInt(scale),
    v = n < 0n ? -n : n;
  return (n < 0n ? "-" : "") + v / d + "." + (v % d).toString().padStart(scale, "0");
};
const round = (n, d) => {
  if (n < 0n || d <= 0n) throw Error("Invalid cost calculation");
  return (n + d / 2n) / d;
};
const count = (n) => {
  if (!Number.isSafeInteger(n) || n < 1) throw Error("Tracked sack sales and returns require whole pieces");
  return n;
};
const abs = (n) => (n < 0n ? -n : n);
const sum = (values) => values.reduce((a, b) => a + b, 0n);

export function rangeMicros(line, offset, quantity) {
  count(quantity);
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset + quantity > line.quantity ||
    !Number.isSafeInteger(line.higherCostQuantity) ||
    line.higherCostQuantity < 0 ||
    line.higherCostQuantity > line.quantity
  )
    throw Error("Invalid original piece range");
  const floor = micros(line.unitCostFloor);
  if (floor * BigInt(line.quantity) + BigInt(line.higherCostQuantity) !== micros(line.totalCost))
    throw Error("Original allocation is inconsistent");
  return floor * BigInt(quantity) + BigInt(Math.max(0, Math.min(quantity, line.higherCostQuantity - offset)));
}
function key(r) {
  return r.sackId + ":" + r.rowNumber;
}
function validateSources(sources, variantId, locationId) {
  const sorted = [...sources].sort((a, b) => a.sackId - b.sackId || a.rowNumber - b.rowNumber || a.offset - b.offset);
  const last = new Map();
  for (const r of sorted) {
    count(r.quantity);
    count(r.sackId);
    count(r.rowNumber);
    if (r.variantId !== variantId || r.locationId !== locationId || !["receiving", "available"].includes(r.status))
      throw Error("Unexpected sack location or stock status");
    rangeMicros(r.allocation, r.offset, r.quantity);
    const end = last.get(key(r));
    if (end !== undefined && end > r.offset) throw Error("Overlapping sack ranges");
    last.set(key(r), r.offset + r.quantity);
  }
  return sorted;
}
/** Tracked receipts are consumed FIFO; legacy residual stock is explicitly untracked. */
export function planSackPosSale(stock, sources, variantId, locationId, quantity) {
  count(quantity);
  return planSackStockRemoval(stock, sources, variantId, locationId, quantity);
}

function legacyStockBasis(ranges, q, original) {
  const trackedQty = sum(ranges.map((r) => BigInt(r.quantity) * S));
  const trackedValue = sum(ranges.map((r) => rangeMicros(r.allocation, r.offset, r.quantity))) * S;
  const legacyQty = q - trackedQty;
  if (legacyQty < 0n) throw Error("Aggregate quantity is below the recorded sack stock");
  let legacyValue = original - trackedValue;
  if ((legacyValue < 0n && abs(legacyValue) >= CENT12 / 2n) || (legacyQty === 0n && abs(legacyValue) >= CENT12 / 2n))
    throw Error("Aggregate stock value disagrees with tracked sack cost");
  if (legacyQty === 0n || legacyValue < 0n) legacyValue = 0n;
  return { legacyQty, legacyValue };
}

function consumeAvailable(ranges, whole, variantId, locationId) {
  let remaining = whole;
  const moved = [];
  let trackedCost = 0n;
  for (const r of ranges) {
    if (r.status !== "available" || remaining === 0) continue;
    const n = Math.min(remaining, r.quantity),
      value = rangeMicros(r.allocation, r.offset, n);
    moved.push({
      sackId: r.sackId,
      sackReference: r.sackReference,
      rowNumber: r.rowNumber,
      variantId,
      locationId,
      offset: r.offset,
      quantity: n,
      value: fixed(value),
    });
    trackedCost += value;
    remaining -= n;
  }
  return { moved, trackedCost, consumed: whole - remaining };
}

function remainingStockAverage(stock, original, total, after) {
  const afterValue = original - total * S;
  if ((afterValue < 0n && abs(afterValue) >= CENT12 / 2n) || (after === 0n && abs(afterValue) >= CENT12 / 2n))
    throw Error("Sale cost exceeds aggregate stock value");
  const nextAverage = after === 0n || afterValue <= 0n ? 0n : round(afterValue, after);
  if (nextAverage > MAX) throw Error("Sale cost exceeds inventory precision");
  const delta = stock.exactValue === undefined ? original - after * nextAverage : total * S;
  // Weighted-average projection can be lossy; never permit a material mismatch.
  if (abs(delta - total * S) >= CENT12 / 2n) throw Error("Sale cost cannot reconcile to aggregate inventory precision");
  return nextAverage;
}

/** Ordinary movements may include fractional legacy units. Physical sack
 * pieces always move as whole units, even on a mixed inventory row. */
export function planSackStockRemoval(stock, sources, variantId, locationId, quantity) {
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity !== Number(quantity.toFixed(6)))
    throw Error("Invalid stock movement quantity");
  const requested = micros(quantity.toFixed(6));
  const q = micros(stock.quantity),
    avg = micros(stock.averageCost),
    original = stockValue12(q, avg, stock.exactValue);
  const ranges = validateSources(sources, variantId, locationId);
  const { legacyQty, legacyValue } = legacyStockBasis(ranges, q, original);
  const { moved, trackedCost, consumed } = consumeAvailable(ranges, Math.floor(quantity), variantId, locationId);
  const legacySold = requested - BigInt(consumed) * S;
  if (legacySold > legacyQty) throw Error("Insufficient sellable stock; receiving sack pieces must be offloaded first");
  const legacyCost = legacySold === 0n ? 0n : round(legacyValue * legacySold, legacyQty * S);
  const total = trackedCost + legacyCost,
    after = q - requested;
  const nextAverage = remainingStockAverage(stock, original, total, after);
  return {
    quantity: fixed(after),
    averageCost: fixed(nextAverage),
    exactCost: fixed(total),
    unitCost: fixed(round(total * S, requested)),
    ranges: moved,
    legacyQuantity: Number(fixed(legacySold)),
    legacyCost: fixed(legacyCost),
  };
}

function validateReturnQuantity(sale, alreadyReturned, quantity) {
  count(quantity);
  if (
    !Number.isSafeInteger(alreadyReturned) ||
    alreadyReturned < 0 ||
    !Number.isSafeInteger(sale.quantity) ||
    alreadyReturned + quantity > sale.quantity
  )
    throw Error("Invalid original sale return quantity");
}

/** Returns select the next original pieces in sale allocation order, including
 * damaged returns. Prior returned units cannot be selected a second time. */
export function planSackPosReturn(sale, alreadyReturned, quantity, resolveAllocation) {
  validateReturnQuantity(sale, alreadyReturned, quantity);
  let cursor = 0,
    cost = 0n,
    legacyQuantity = 0,
    legacyCost = 0n;
  const ranges = [];
  const begin = alreadyReturned,
    end = begin + quantity;
  const totalQuantity = sale.ranges.reduce((n, r) => n + r.quantity, 0) + sale.legacyQuantity;
  if (totalQuantity !== sale.quantity) throw Error("Sale allocation quantity is inconsistent");
  let originalTotal = micros(sale.legacyCost);
  for (const r of sale.ranges) {
    const line = resolveAllocation(r);
    const full = rangeMicros(line, r.offset, r.quantity);
    if (full !== micros(r.value)) throw Error("Original sold piece cost changed");
    originalTotal += full;
    const a = Math.max(begin, cursor),
      b = Math.min(end, cursor + r.quantity);
    if (a < b) {
      const offset = r.offset + a - cursor,
        n = b - a,
        v = rangeMicros(line, offset, n);
      ranges.push({ ...r, offset, quantity: n, value: fixed(v) });
      cost += v;
    }
    cursor += r.quantity;
  }
  if (originalTotal !== micros(sale.exactCost)) throw Error("Original sale total cost is inconsistent");
  const a = Math.max(begin, cursor),
    b = Math.min(end, cursor + sale.legacyQuantity);
  if (a < b) {
    const value = micros(sale.legacyCost),
      n = BigInt(sale.legacyQuantity);
    legacyQuantity = b - a;
    // Prefix division makes every partial return sum exactly to the original legacy cost.
    legacyCost = (value * BigInt(b - cursor)) / n - (value * BigInt(a - cursor)) / n;
    cost += legacyCost;
  }
  if (ranges.reduce((n, r) => n + r.quantity, 0) + legacyQuantity !== quantity)
    throw Error("Return allocation incomplete");
  return {
    ranges,
    legacyQuantity,
    legacyCost: fixed(legacyCost),
    exactCost: fixed(cost),
    unitCost: fixed(round(cost, BigInt(quantity))),
  };
}

function groupChanges(changes) {
  const wanted = new Map();
  for (const c of changes) {
    count(c.quantity);
    if (!Number.isSafeInteger(c.offset) || c.offset < 0) throw Error("Invalid POS range offset");
    const list = wanted.get(key(c)) ?? [];
    list.push({ ...c, remaining: c.quantity });
    wanted.set(key(c), list);
  }
  for (const list of wanted.values()) {
    list.sort((a, b) => a.offset - b.offset);
    for (let i = 1; i < list.length; i++)
      if (list[i - 1].offset + list[i - 1].quantity > list[i].offset) throw Error("Overlapping POS movement");
  }
  return wanted;
}

function hasExpectedPosStatus(original, disposition, saleItemId) {
  return disposition === "sale"
    ? original.status === "available"
    : original.status === "sold" && original.saleItemId === saleItemId;
}

function changedPosRange(original, offset, quantity, disposition, saleItemId) {
  const next = {
    ...original,
    offset,
    quantity,
    status: disposition === "sale" ? "sold" : disposition === "restock" ? "available" : "discarded",
  };
  if (disposition === "sale") next.saleItemId = saleItemId;
  else delete next.saleItemId;
  return next;
}

function changePosBatch(original, list, saleItemId, disposition) {
  if (!list) return [{ ...original }];
  const result = [];
  const start = original.offset,
    end = start + original.quantity;
  let cursor = start;
  for (const c of list) {
    const a = Math.max(start, c.offset),
      b = Math.min(end, c.offset + c.quantity);
    if (a >= b) continue;
    if (
      a < cursor ||
      original.variantId !== c.variantId ||
      original.locationId !== c.locationId ||
      !hasExpectedPosStatus(original, disposition, saleItemId)
    )
      throw Error("Requested POS piece is no longer in its original sale/stock range");
    if (a > cursor) result.push({ ...original, offset: cursor, quantity: a - cursor });
    result.push(changedPosRange(original, a, b - a, disposition, saleItemId));
    cursor = b;
    c.remaining -= b - a;
  }
  if (cursor < end) result.push({ ...original, offset: cursor, quantity: end - cursor });
  return result;
}

/** Apply exact subranges rather than re-running FIFO against today's stock.
 * Caller owns full source validation and persists the result atomically. */
export function applySackPosRangeChanges(batches, changes, saleItemId, disposition) {
  count(saleItemId);
  if (!["sale", "restock", "discard"].includes(disposition)) throw Error("Invalid POS range disposition");
  const wanted = groupChanges(changes);
  const result = batches.flatMap((original) =>
    changePosBatch(original, wanted.get(key(original)), saleItemId, disposition)
  );
  if ([...wanted.values()].some((list) => list.some((c) => c.remaining !== 0)))
    throw Error("Original POS piece range is missing");
  return result.sort((a, b) => a.sackId - b.sackId || a.rowNumber - b.rowNumber || a.offset - b.offset);
}

function bookedSelection(moved, line, selected, prefix) {
  let booked = 0n,
    covered = 0;
  const cent = (n) => round(n, 10000n);
  for (const r of selected) {
    if (key(r) !== key(moved)) continue;
    const a = Math.max(r.offset, moved.offset),
      b = Math.min(r.offset + r.quantity, moved.offset + moved.quantity);
    if (a >= b) continue;
    const before = a === moved.offset ? 0n : rangeMicros(line, moved.offset, a - moved.offset);
    const portion = rangeMicros(line, a, b - a);
    booked += cent(prefix + before + portion) - cent(prefix + before);
    covered += b - a;
  }
  return { booked, covered };
}

/** Stable cents allocated when pieces are offloaded. A later sale or return
 * of any subset carries those same cents, independent of selling order. */
export function bookedSackPieceCost(events, selected, resolveAllocation) {
  let prefix = 0n,
    booked = 0n,
    covered = 0;
  for (const event of events) {
    for (const moved of event.movedRanges) {
      const line = resolveAllocation(moved);
      const full = rangeMicros(line, moved.offset, moved.quantity);
      if (full !== micros(moved.value)) throw Error("Offload cost evidence changed");
      const portion = bookedSelection(moved, line, selected, prefix);
      booked += portion.booked;
      covered += portion.covered;
      prefix += full;
    }
  }
  if (covered !== selected.reduce((n, r) => n + r.quantity, 0))
    throw Error("Offload evidence does not cover the sold pieces");
  return fixed(booked, 2);
}
