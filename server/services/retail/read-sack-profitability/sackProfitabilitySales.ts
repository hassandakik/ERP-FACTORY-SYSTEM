import { z } from "zod";
import { savedSackSaleAllocationSchema } from "../retail-sack-custody/retailSackPosEvidence";
import { rangeMicros, type OriginalCostLine, type SaleRange } from "../retail-sack-custody/retailSackPosAllocation.mjs";
import { moneyMicros, moneyCents, rowKey, eachOverlap, type PieceIndex } from "./sackProfitabilityPieces";
import { requireEvidence } from "./sackProfitabilityFilters";
import { defined } from "@shared/defined";

const amount = z.string().regex(/^\d+(?:\.\d+)?$/);
const signed = z.string().regex(/^-?\d+(?:\.\d+)?$/);
const qty = z.coerce.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const ident = z.number().int().positive();
const returned = z.object({
  id: ident,
  cancellation: z.boolean().optional(),
  quantity: qty,
  restocked: z.boolean(),
  refundNet: signed,
  movement: z.unknown(),
  delta: signed.nullable(),
  locationId: ident,
  variantId: ident,
});
export const reportSaleSchema = z.object({
  saleId: ident,
  saleItemId: ident,
  locationId: ident,
  variantId: ident,
  status: z.enum(["completed", "canceled"]),
  quantity: qty,
  returnedQuantity: qty,
  net: amount,
  delta: signed.nullable(),
  movement: z.unknown(),
  returns: z.array(returned),
});
export type ProfitSale = z.infer<typeof reportSaleSchema>;
const returnAllocation = z.object({
  format: z.literal(1),
  quantity: qty,
  disposition: z.enum(["restock", "discard"]),
  ranges: savedSackSaleAllocationSchema.shape.ranges,
  legacyQuantity: qty,
  exactCost: amount,
  legacyCost: amount,
  bookedCost: amount,
});
const grossPart = (c: bigint, quantity: number, n: number) =>
  (2n * c * BigInt(n) + BigInt(quantity)) / (2n * BigInt(quantity));
const part = (c: bigint, quantity: number, start: number, n: number) =>
  grossPart(c, quantity, start + n) - grossPart(c, quantity, start);

type Tracking = z.infer<typeof savedSackSaleAllocationSchema>;
type Refund = ProfitSale["returns"][number];
type ReturnAllocation = z.infer<typeof returnAllocation>;
type CreditRange = ReturnType<typeof rangeWriter>;
function saleTracking(sale: ProfitSale) {
  const { quantity } = sale;
  const tracking = savedSackSaleAllocationSchema.parse(sale.movement);
  requireEvidence(
    quantity > 0 &&
      tracking.quantity === quantity &&
      Number(sale.delta) === -quantity &&
      tracking.ranges.reduce((acc, r) => acc + r.quantity, tracking.legacyQuantity) === quantity &&
      tracking.ranges.reduce((acc, r) => acc + moneyMicros(r.value), moneyMicros(tracking.legacyCost)) ===
        moneyMicros(tracking.exactCost),
    "Original POS sale movement does not reconcile"
  );
  return tracking;
}

function rangeWriter(index: PieceIndex, lines: Map<string, OriginalCostLine>, sale: ProfitSale) {
  const { saleItemId } = sale;
  return (
    r: SaleRange,
    start: number,
    amount: (from: number, n: number) => bigint,
    kind: "sale" | "restock" | "discard"
  ) => {
    const key = rowKey(r.sackId, r.rowNumber),
      ranges = index.get(key);
    if (!ranges) return null; // mixed sale may also include another sack outside this query
    const line = defined(lines.get(key), `sack line ${key}`);
    requireEvidence(
      r.variantId === sale.variantId &&
        r.locationId === sale.locationId &&
        rangeMicros(line, r.offset, r.quantity) === moneyMicros(r.value),
      "Original piece cost or sale location changed"
    );
    let covered = 0,
      booked = 0n;
    eachOverlap(ranges, r.offset, r.quantity, (p, begin, n) => {
      requireEvidence(
        p.variantId === r.variantId && p.sackReference === r.sackReference && p.offloadDate !== null,
        "Sale references unopened or unrelated stock"
      );
      const signedQty = kind === "sale" ? n : -n;
      p.netSold += signedQty;
      p.soldIds.set(saleItemId, (p.soldIds.get(saleItemId) ?? 0) + signedQty);
      p.revenue += amount(start + begin - r.offset, n);
      if (kind === "discard") {
        p.damaged += n;
        p.damagedCost += p.costFor(begin, n);
      }
      covered += n;
      booked += p.costFor(begin, n);
    });
    requireEvidence(covered === r.quantity, "Sale references an unknown physical range");
    return booked;
  };
}

function originalSale(tracking: Tracking, creditRange: CreditRange, sale: ProfitSale) {
  const { quantity } = sale;
  const revenue = moneyCents(sale.net);
  let cursor = 0;
  const legacyBooked = moneyCents(tracking.legacyBookedCost);
  requireEvidence(legacyBooked === moneyCents(tracking.legacyCost), "Original untracked sale cost changed");
  let bookedSale = legacyBooked,
    allSources = true;
  for (const r of tracking.ranges) {
    const booked = creditRange(r, cursor, (a, n) => part(revenue, quantity, a, n), "sale");
    if (booked === null) allSources = false;
    else bookedSale += booked;
    cursor += r.quantity;
  }
  requireEvidence(
    allSources ? bookedSale === moneyCents(tracking.bookedCost) : bookedSale <= moneyCents(tracking.bookedCost),
    "Booked sale cost differs from original pieces"
  );
  return { cursor, legacyBooked, revenue, tracking, sale, creditRange };
}

type BookedSale = ReturnType<typeof originalSale>;
function verifyRefundMovement(refund: Refund, sale: ProfitSale, already: number) {
  const { quantity } = sale;
  const n = refund.quantity;
  if (refund.cancellation)
    requireEvidence(sale.status === "canceled" && already + n === quantity, "Unexpected cancellation movement");
  requireEvidence(
    n > 0 &&
      already + n <= quantity &&
      refund.locationId === sale.locationId &&
      refund.variantId === sale.variantId &&
      refund.delta !== null &&
      Number(refund.delta) === (refund.restocked ? n : 0),
    "Return stock movement is incomplete"
  );
}
function returnTracking(refund: Refund, sale: ProfitSale, already: number) {
  verifyRefundMovement(refund, sale, already);
  const n = refund.quantity;
  const returned = returnAllocation.parse(refund.movement);
  requireEvidence(
    returned.quantity === n &&
      returned.disposition === (refund.restocked ? "restock" : "discard") &&
      returned.ranges.reduce((sum, r) => sum + r.quantity, returned.legacyQuantity) === n &&
      returned.ranges.reduce((sum, r) => sum + moneyMicros(r.value), moneyMicros(returned.legacyCost)) ===
        moneyMicros(returned.exactCost),
    "Original POS return does not reconcile"
  );
  return returned;
}

function matchingReturn(
  r: SaleRange,
  restored: SaleRange | undefined,
  length: number,
  offset: number
): asserts restored is SaleRange {
  requireEvidence(
    length > 0 &&
      restored &&
      restored.sackId === r.sackId &&
      restored.sackReference === r.sackReference &&
      restored.rowNumber === r.rowNumber &&
      restored.variantId === r.variantId &&
      restored.locationId === r.locationId &&
      restored.offset === offset &&
      restored.quantity === length,
    "Return does not match the original sold pieces"
  );
}

type ReturnCursor = { already: number; rangeIndex: number; rangeStart: number };
function matchRefundRanges(bookedSale: BookedSale, returned: ReturnAllocation, state: ReturnCursor, refund: Refund) {
  const {
    sale: { quantity },
    tracking,
    creditRange,
    revenue,
  } = bookedSale;
  const { already } = state,
    n = refund.quantity;
  const net = moneyCents(refund.refundNet),
    adjust = net - part(revenue, quantity, already, n);
  let pos = already,
    j = 0,
    bookedRefund = 0n,
    allReturnedSources = true;
  while (pos < already + n && state.rangeIndex < tracking.ranges.length) {
    const r = tracking.ranges[state.rangeIndex],
      length = Math.min(already + n, state.rangeStart + r.quantity) - pos;
    const restored = returned.ranges[j++];
    matchingReturn(r, restored, length, r.offset + pos - state.rangeStart);
    const booked = creditRange(
      restored,
      pos,
      (a, q) =>
        -part(revenue, quantity, a, q) -
        (adjust < 0n ? -part(-adjust, n, a - already, q) : part(adjust, n, a - already, q)),
      returned.disposition
    );
    if (booked === null) allReturnedSources = false;
    else bookedRefund += booked;
    pos += length;
    if (pos === state.rangeStart + r.quantity) {
      state.rangeIndex++;
      state.rangeStart += r.quantity;
    }
  }
  requireEvidence(
    j === returned.ranges.length && already + n - pos === returned.legacyQuantity,
    "Return references a different sale range"
  );
  return { bookedRefund, allReturnedSources };
}

function applyRefund(bookedSale: BookedSale, state: ReturnCursor, refund: Refund) {
  const { tracking, cursor, legacyBooked, sale } = bookedSale;
  const { already } = state;
  const returned = returnTracking(refund, sale, already);
  const matched = matchRefundRanges(bookedSale, returned, state, refund);
  const { allReturnedSources } = matched;
  let { bookedRefund } = matched;
  if (returned.legacyQuantity > 0) {
    const units = BigInt(tracking.legacyQuantity),
      start = BigInt(Math.max(0, already - cursor));
    requireEvidence(units > 0n, "Return references absent untracked stock");
    bookedRefund += (legacyBooked * (start + BigInt(returned.legacyQuantity))) / units - (legacyBooked * start) / units;
  }
  requireEvidence(
    allReturnedSources
      ? bookedRefund === moneyCents(returned.bookedCost)
      : bookedRefund <= moneyCents(returned.bookedCost),
    "Booked return cost differs from original pieces"
  );
  state.already += refund.quantity;
}

export function applyProfitSale(index: PieceIndex, lines: Map<string, OriginalCostLine>, sale: ProfitSale) {
  const tracking = saleTracking(sale);
  const booked = originalSale(tracking, rangeWriter(index, lines, sale), sale);
  const state: ReturnCursor = { already: 0, rangeIndex: 0, rangeStart: 0 };
  let returnedQuantity = 0;
  for (const refund of sale.returns) {
    applyRefund(booked, state, refund);
    if (!refund.cancellation) returnedQuantity += refund.quantity;
  }
  requireEvidence(
    returnedQuantity === sale.returnedQuantity && (sale.status !== "canceled" || state.already === sale.quantity),
    "Recorded POS returns do not reconcile to the original sale"
  );
}
