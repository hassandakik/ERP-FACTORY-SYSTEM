import { MoneyDecimal } from "../../../lib/money";
import { rangeMicros } from "../retail-sack-custody/retailSackPosAllocation.mjs";
import { type SackRange, type SubmittedSack } from "../retail-sack-custody/retailSackBatchModel";
import type { savedSackOffloadEventSchema } from "../retail-sack-custody/assertPriorSackOffloadsTx";
import type { z } from "zod";
import { requireEvidence } from "./sackProfitabilityFilters";
import { defined } from "@shared/defined";

export type Offload = z.infer<typeof savedSackOffloadEventSchema>;
export const moneyCents = (n: string) => BigInt(new MoneyDecimal(n).times(100).toFixed(0));
export const moneyMicros = (n: string) => BigInt(new MoneyDecimal(n).times(1000000).toFixed(0));
export const cents = (micros: bigint) => (micros + 5000n) / 10000n;
export const dollars = (c: bigint) => new MoneyDecimal(c.toString()).div(100).toFixed(2);
const overlap = (a: number, n: number, b: number, m: number) => Math.min(a + n, b + m) - Math.max(a, b);
type CostRange = {
  offset: number;
  quantity: number;
  valueBefore: bigint;
  offloadDate: string | null;
};
export type ProfitPiece = {
  sackId: number;
  rowNumber: number;
  variantId: number;
  barcode: string;
  locationId: number;
  sackReference: string;
  offset: number;
  quantity: number;
  cost: bigint;
  status: SackRange["status"];
  saleItemId?: number;
  offloadDate: string | null;
  revenue: bigint;
  damagedCost: bigint;
  netSold: number;
  damaged: number;
  shortage: number;
  soldIds: Map<number, number>;
  costFor: (offset: number, quantity: number) => bigint;
};
export type PieceIndex = Map<string, ProfitPiece[]>;
export const rowKey = (sackId: number, rowNumber: number) => sackId + "/" + rowNumber;
export function eachOverlap<T extends { offset: number; quantity: number }>(
  ranges: readonly T[],
  offset: number,
  quantity: number,
  fn: (r: T, begin: number, n: number) => void
) {
  let low = 0,
    high = ranges.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (ranges[mid].offset + ranges[mid].quantity <= offset) low = mid + 1;
    else high = mid;
  }
  for (let i = low; i < ranges.length && ranges[i].offset < offset + quantity; i++) {
    const r = ranges[i],
      n = overlap(r.offset, r.quantity, offset, quantity);
    if (n > 0) fn(r, Math.max(offset, r.offset), n);
  }
}
type CostLine = SubmittedSack["allocation"]["lines"][number];
type Ledger = ReturnType<typeof offloadLedger>;
function offloadLedger(sack: SubmittedSack, sackId: number) {
  const lines = new Map(sack.allocation.lines.map((l) => [l.rowNumber, l]));
  const identities = new Map(sack.batches.map((r) => [r.rowNumber, r]));
  const offloaded = new Map<number, CostRange[]>();
  return { lines, identities, offloaded, running: 0n, movedQuantity: 0, sackId, locationId: sack.locationId };
}

function indexMovedRange(ledger: Ledger, e: Offload, m: Offload["movedRanges"][number]) {
  const { lines, identities, offloaded, running, sackId, locationId } = ledger;
  const line = lines.get(m.rowNumber),
    identity = identities.get(m.rowNumber);
  requireEvidence(
    line &&
      identity &&
      m.sackId === sackId &&
      e.sackId === sackId &&
      m.variantId === identity.variantId &&
      m.barcode === identity.barcode &&
      m.locationId === e.toLocationId &&
      e.fromLocationId === locationId,
    "Offload source identity changed"
  );
  const value = rangeMicros(line, m.offset, m.quantity);
  requireEvidence(value === moneyMicros(m.value), "Offload range value changed");
  const list = offloaded.get(m.rowNumber) ?? [];
  list.push({
    offset: m.offset,
    quantity: m.quantity,
    valueBefore: running,
    offloadDate: e.offloadDate,
  });
  offloaded.set(m.rowNumber, list);
  ledger.running += value;
  return value;
}

function indexOffload(ledger: Ledger, e: Offload) {
  let eventCost = 0n,
    eventQty = 0;
  for (const m of e.movedRanges) {
    eventCost += indexMovedRange(ledger, e, m);
    eventQty += m.quantity;
  }
  ledger.movedQuantity += eventQty;
  const { running, movedQuantity } = ledger;
  requireEvidence(
    moneyMicros(e.movedValue) === eventCost &&
      e.movedQuantity === eventQty &&
      e.cumulativeQuantity === movedQuantity &&
      moneyMicros(e.cumulativeValue) === running &&
      moneyCents(e.cumulativeBookedValue) === cents(running) &&
      moneyCents(e.bookedValue) === cents(running) - cents(running - eventCost),
    "Offload cost does not reconcile"
  );
}

function verifyOffloadCoverage(offloaded: Ledger["offloaded"]) {
  for (const ranges of offloaded.values()) {
    ranges.sort((a, b) => a.offset - b.offset);
    for (let i = 1; i < ranges.length; i++)
      requireEvidence(ranges[i - 1].offset + ranges[i - 1].quantity <= ranges[i].offset, "Duplicate offload coverage");
  }
}

function pieceWriter(index: PieceIndex, sackReference: string, batch: SackRange, line: CostLine) {
  return (base: CostRange, a: number, n: number) => {
    const calc = (o: number, q: number) => {
      const prefix = o === base.offset ? 0n : rangeMicros(line, base.offset, o - base.offset);
      return cents(base.valueBefore + prefix + rangeMicros(line, o, q)) - cents(base.valueBefore + prefix);
    };
    const key = rowKey(batch.sackId, batch.rowNumber),
      list = index.get(key) ?? [];
    list.push({
      ...batch,
      sackReference,
      offset: a,
      quantity: n,
      cost: calc(a, n),
      costFor: calc,
      offloadDate: base.offloadDate,
      revenue: 0n,
      damagedCost: 0n,
      damaged: 0,
      shortage: 0,
      netSold: 0,
      soldIds: new Map(),
    });
    index.set(key, list);
  };
}

function indexBatch(index: PieceIndex, ledger: Ledger, sackReference: string, batch: SackRange) {
  const { lines, offloaded, running } = ledger;
  const line = defined(lines.get(batch.rowNumber), `sack line ${batch.rowNumber}`);
  const add = pieceWriter(index, sackReference, batch, line);
  let covered = 0;
  eachOverlap(offloaded.get(batch.rowNumber) ?? [], batch.offset, batch.quantity, (r, a, n) => {
    add(r, a, n);
    covered += n;
  });
  if (batch.status === "receiving") {
    requireEvidence(!covered, "Receiving stock has already been offloaded");
    add(
      {
        offset: batch.offset,
        quantity: batch.quantity,
        valueBefore: running,
        offloadDate: null,
      },
      batch.offset,
      batch.quantity
    );
    ledger.running += rangeMicros(line, batch.offset, batch.quantity);
  } else requireEvidence(covered === batch.quantity, "A stock range is missing its original offload");
}

/** Existing offload journals round the running USD value at the boundary of
 * each moved interval. Unopened ranges follow the moved portion of that ledger. */
export function indexProfitPieces(index: PieceIndex, sackId: number, sack: SubmittedSack, events: Offload[]) {
  const ledger = offloadLedger(sack, sackId);
  for (const e of events) indexOffload(ledger, e);
  verifyOffloadCoverage(ledger.offloaded);
  for (const batch of sack.batches) indexBatch(index, ledger, sack.sackReference, batch);
  requireEvidence(
    ledger.running === moneyMicros(sack.baseTotal),
    "Booked sack stock does not reconcile to its receipt"
  );
}
