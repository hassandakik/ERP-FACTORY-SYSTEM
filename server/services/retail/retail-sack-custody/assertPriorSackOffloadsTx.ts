/** Reconcile recorded partial offloads and their actual journals before another transfer. */
import { and, eq, inArray } from "drizzle-orm";
import { accountingPostingRequests, retailStockOperations, voucherEntries, vouchers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { MoneyDecimal } from "../../../lib/money";
import { liveReversalOfTx } from "../../accounting/voucherCorrectionHelpers";
import { retailSackRangeCost } from "./retailSackCostAllocation.mjs";
import type { OffloadSource } from "./retailSackOffloadPlan.mjs";
import { z } from "zod";
import {
  hasOtherParty,
  type SackVoucherEntry,
  type SackVoucher,
  matchesPostedSackJournal,
  matchesSackPosting,
  matchesSackTransferSides,
} from "./sackJournalEvidence";
import { defined } from "@shared/defined";

const id = z.number().int().positive();
const money = z.string().regex(/^\d{1,14}\.\d{6}$/);
const cents = z.string().regex(/^\d{1,14}\.\d{2}$/);
export const savedSackOffloadEventSchema = z.object({
  operationId: id,
  sackId: id,
  fromLocationId: id,
  toLocationId: id,
  sourceAccountId: id,
  destinationAccountId: id,
  movedQuantity: id,
  movedValue: money,
  bookedValue: cents,
  cumulativeQuantity: id,
  cumulativeValue: money,
  cumulativeBookedValue: cents,
  voucherId: id.nullable(),
  offloadDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  movedRanges: z
    .array(
      z.object({
        sackId: id,
        rowNumber: id,
        variantId: id,
        barcode: z.string().min(1),
        locationId: id,
        offset: z.number().int().nonnegative(),
        quantity: id,
        status: z.literal("available"),
        value: money,
      })
    )
    .min(1),
});

type OffloadEvent = z.infer<typeof savedSackOffloadEventSchema>;
type SourceState = NonNullable<OffloadSource["offloadState"]>;
type Interval = { start: number; end: number };
type Accumulator = ReturnType<typeof initialHistory>;
async function readPriorOffloads(tx: DbTransaction, companyId: number, sackId: number) {
  const records = await tx
    .select({ id: retailStockOperations.id, metadata: retailStockOperations.metadata })
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.operationType, "sack_offload"),
        eq(retailStockOperations.referenceId, String(sackId))
      )
    )
    .orderBy(retailStockOperations.id)
    .limit(5001);
  if (records.length > 5000) throw Error("Offload history exceeds supported verification size");
  return records;
}

function initialHistory(sack: OffloadSource) {
  const allocations = new Map(sack.allocation.lines.map((l) => [l.rowNumber, l]));
  const intervals = new Map<number, Array<{ start: number; end: number }>>();
  const original = new Map(sack.batches.map((r) => [r.rowNumber, r]));
  return { allocations, intervals, original, quantity: 0, exact: new MoneyDecimal(0), booked: new MoneyDecimal(0) };
}

function validateRange(
  e: OffloadEvent,
  range: OffloadEvent["movedRanges"][number],
  { allocations, original }: Accumulator
) {
  const line = allocations.get(range.rowNumber),
    source = original.get(range.rowNumber);
  if (
    !line ||
    !source ||
    range.sackId !== e.sackId ||
    range.locationId !== e.toLocationId ||
    range.variantId !== source.variantId ||
    range.barcode !== source.barcode ||
    !new MoneyDecimal(retailSackRangeCost(line, range.offset, range.quantity)).eq(range.value)
  )
    throw Error("Prior offload piece allocation changed");
}

function addMovedRanges(e: OffloadEvent, history: Accumulator) {
  const { intervals } = history;
  let q = 0,
    v = new MoneyDecimal(0);
  for (const range of e.movedRanges) {
    validateRange(e, range, history);
    const row = intervals.get(range.rowNumber) ?? [];
    row.push({ start: range.offset, end: range.offset + range.quantity });
    intervals.set(range.rowNumber, row);
    q += range.quantity;
    v = v.plus(range.value);
  }
  return { q, v };
}

function reconcileEventTotals(e: OffloadEvent, history: Accumulator) {
  const { q, v } = addMovedRanges(e, history);
  let { quantity, exact, booked } = history;
  const previousRounded = exact.toDecimalPlaces(2);
  quantity += q;
  exact = exact.plus(v);
  booked = booked.plus(e.bookedValue);
  if (
    q !== e.movedQuantity ||
    !v.eq(e.movedValue) ||
    quantity !== e.cumulativeQuantity ||
    !exact.eq(e.cumulativeValue) ||
    !exact.toDecimalPlaces(2).minus(previousRounded).eq(e.bookedValue) ||
    !booked.eq(e.cumulativeBookedValue)
  )
    throw Error("Prior offload cumulative value changed");
  Object.assign(history, { quantity, exact, booked });
}

function verifyEventIdentity(
  e: OffloadEvent,
  operationId: number,
  sackId: number,
  sourceLocation: number,
  state: SourceState
) {
  if (
    e.operationId !== operationId ||
    e.sackId !== sackId ||
    e.fromLocationId !== sourceLocation ||
    e.toLocationId !== state.destinationLocationId ||
    e.sourceAccountId !== state.sourceAccountId ||
    e.destinationAccountId !== state.destinationAccountId
  )
    throw Error("Prior offload event ownership or account mapping changed");
  if (
    (e.sourceAccountId === e.destinationAccountId || new MoneyDecimal(e.bookedValue).isZero()) !==
    (e.voucherId === null)
  )
    throw Error("Prior offload has an unexpected journal");
}

// The union of historical moved ranges must equal the current non-receiving
// ranges, even after subsequent sales/returns split those original ranges.
function merge(ranges: Interval[]) {
  const result: Array<{ start: number; end: number }> = [];
  for (const r of ranges.sort((a, b) => a.start - b.start)) {
    const last = result.at(-1);
    if (last && r.start < last.end) throw Error("Duplicate offloaded piece range");
    if (last && r.start === last.end) last.end = r.end;
    else result.push({ ...r });
  }
  return result;
}
function verifyMovedCoverage(sack: OffloadSource, intervals: Map<number, Interval[]>) {
  const current = new Map<number, Array<{ start: number; end: number }>>();
  for (const r of sack.batches.filter((r) => r.status !== "receiving")) {
    const row = current.get(r.rowNumber) ?? [];
    row.push({ start: r.offset, end: r.offset + r.quantity });
    current.set(r.rowNumber, row);
  }
  for (const row of new Set([...current.keys(), ...intervals.keys()])) {
    if (JSON.stringify(merge(current.get(row) ?? [])) !== JSON.stringify(merge(intervals.get(row) ?? [])))
      throw Error("Prior offload history does not cover the current moved pieces");
  }
}

async function readJournalGroup(tx: DbTransaction, companyId: number, group: OffloadEvent[]) {
  const voucherIds = group.map((e) => defined(e.voucherId, "posted offload voucher"));
  const headers = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.companyId, companyId), inArray(vouchers.id, voucherIds)))
    .orderBy(vouchers.id)
    .for("update");
  const entries = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), inArray(voucherEntries.voucherId, voucherIds)))
    .for("update");
  const markers = await tx
    .select()
    .from(accountingPostingRequests)
    .where(
      and(
        eq(accountingPostingRequests.companyId, companyId),
        inArray(
          accountingPostingRequests.idempotencyKey,
          group.map((e) => `retail-sack-offload:${e.operationId}`)
        )
      )
    );
  const byId = new Map(headers.map((v) => [v.id, v]));
  const byKey = new Map(markers.map((m) => [m.idempotencyKey, m]));
  const sides = new Map<number, typeof entries>();
  for (const line of entries) {
    const list = sides.get(line.voucherId) ?? [];
    list.push(line);
    sides.set(line.voucherId, list);
  }
  return { byId, byKey, sides };
}

function hasParty(entry: SackVoucherEntry) {
  return entry.supplierId !== null || hasOtherParty(entry);
}
function matchesOffloadHeader(v: SackVoucher, e: OffloadEvent, amount: InstanceType<typeof MoneyDecimal>) {
  return (
    matchesPostedSackJournal(v, `RETAIL-SACK-OFF-${e.operationId}`, e.toLocationId, e.offloadDate) &&
    v.currency === "USD" &&
    new MoneyDecimal(v.totalAmount ?? "0").eq(amount)
  );
}
async function verifyOffloadJournal(
  tx: DbTransaction,
  companyId: number,
  e: OffloadEvent,
  { byId, byKey, sides }: Awaited<ReturnType<typeof readJournalGroup>>
) {
  const voucherId = defined(e.voucherId, "posted offload voucher");
  const v = byId.get(voucherId),
    m = byKey.get(`retail-sack-offload:${e.operationId}`);
  const lines = sides.get(voucherId) ?? [],
    amount = new MoneyDecimal(e.bookedValue);

  if (
    !v ||
    !matchesOffloadHeader(v, e, amount) ||
    !matchesSackPosting(m, "retail-sack-offload", e.operationId, v.id) ||
    lines.some(hasParty) ||
    !matchesSackTransferSides(lines, e.destinationAccountId, e.sourceAccountId, amount) ||
    (await liveReversalOfTx(tx, companyId, v.id))
  )
    throw Error("Prior offload journal is missing, reversed or inconsistent");
}

async function verifyOffloadJournals(tx: DbTransaction, companyId: number, events: OffloadEvent[]) {
  const posted = events.filter((e) => e.voucherId !== null);
  const ids = posted.flatMap((e) => (e.voucherId === null ? [] : [e.voucherId]));
  if (new Set(ids).size !== ids.length) throw Error("Duplicate prior offload journal");
  // Fetch in bounded groups to stay within PostgreSQL parameter limits.
  for (let i = 0; i < posted.length; i += 500) {
    const group = posted.slice(i, i + 500);
    const journals = await readJournalGroup(tx, companyId, group);
    for (const e of group) await verifyOffloadJournal(tx, companyId, e, journals);
  }
}

export async function assertPriorSackOffloadsTx(
  tx: DbTransaction,
  companyId: number,
  sackId: number,
  sack: OffloadSource
) {
  const records = await readPriorOffloads(tx, companyId, sackId);
  const state = sack.offloadState;
  if (!state) {
    if (records.length) throw Error("Unexpected prior offload events");
    return [];
  }
  if (!records.length) throw Error("Prior offload events are missing");

  const history = initialHistory(sack);
  const events = records.map((record) => {
    const e = savedSackOffloadEventSchema.parse(record.metadata);
    verifyEventIdentity(e, record.id, sackId, sack.locationId, state);
    reconcileEventTotals(e, history);
    return e;
  });
  const { quantity, exact, booked, intervals } = history;
  if (quantity !== state.quantity || !exact.eq(state.exactValue) || !booked.eq(state.bookedValue))
    throw Error("Prior offload events do not reconcile to sack state");

  verifyMovedCoverage(sack, intervals);
  await verifyOffloadJournals(tx, companyId, events);
  return events;
}
