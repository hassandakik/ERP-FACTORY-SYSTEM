import { retailSackRangeCost } from "./retailSackCostAllocation.mjs";
const SCALE = 1000000n;
const micros = (s) => {
  if (typeof s !== "string" || !/^\d{1,14}(?:\.\d{1,6})?$/.test(s)) throw Error("Invalid sack value");
  const [w, f = ""] = s.split(".");
  return BigInt(w) * SCALE + BigInt(f.padEnd(6, "0"));
};
const fixed = (n, scale = 6) => {
  const d = 10n ** BigInt(scale);
  return n / d + "." + (n % d).toString().padStart(scale, "0");
};
const cents = (n) => (n + 5000n) / 10000n;
const positive = (n) => Number.isSafeInteger(n) && n > 0;
const add = (a, b) => {
  const n = a + b;
  if (!Number.isSafeInteger(n)) throw Error("Sack quantity exceeds safe precision");
  return n;
};

function recordVariant(variants, range, value) {
  const prev = variants.get(range.variantId) || {
    variantId: range.variantId,
    barcode: range.barcode,
    rowNumber: range.rowNumber,
    quantity: 0,
    value: 0n,
  };
  if (prev.barcode !== range.barcode || prev.rowNumber !== range.rowNumber)
    throw Error("Ambiguous sack variant allocation");
  prev.quantity = add(prev.quantity, range.quantity);
  prev.value += value;
  variants.set(range.variantId, prev);
}

function sumOffloadRanges(sackId, sack) {
  const allocation = new Map(sack.allocation.lines.map((l) => [l.rowNumber, l]));
  if (allocation.size !== sack.allocation.lines.length) throw Error("Duplicate sack allocation");
  let receiving = 0n,
    remainingQuantity = 0,
    prior = 0n,
    priorQuantity = 0;
  const variants = new Map();
  for (const range of sack.batches) {
    const line = allocation.get(range.rowNumber);
    if (!line || range.sackId !== sackId) throw Error("Invalid sack range identity");
    const value = micros(retailSackRangeCost(line, range.offset, range.quantity));
    if (range.status === "receiving") {
      if (range.locationId !== sack.locationId) throw Error("Receiving range has an unexpected location");
      receiving += value;
      remainingQuantity = add(remainingQuantity, range.quantity);
      recordVariant(variants, range, value);
    } else {
      prior += value;
      priorQuantity = add(priorQuantity, range.quantity);
    }
  }
  return { remainingQuantity, receiving, priorQuantity, prior, variants };
}

function verifyOffloadState(sack, priorQuantity, prior) {
  const state = sack.offloadState;
  if (state) {
    if (
      !positive(state.destinationLocationId) ||
      state.destinationLocationId === sack.locationId ||
      !positive(state.sourceAccountId) ||
      !positive(state.destinationAccountId) ||
      state.quantity !== priorQuantity ||
      state.exactValue !== fixed(prior) ||
      state.bookedValue !== fixed(cents(prior), 2)
    )
      throw Error("Prior offload history does not reconcile to the source sack");
  } else if (priorQuantity !== 0) throw Error("Prior offload history is missing");
  return state;
}

function requestedLines(selection, summary) {
  const lines =
    selection.mode === "all"
      ? summary.variants.map((v) => ({ variantId: v.variantId, quantity: v.quantity }))
      : selection.mode === "partial"
        ? selection.lines
        : null;
  if (!Array.isArray(lines) || !lines.length) throw Error("No receiving pieces selected");
  return lines;
}

function offloadQuantities(selection, summary) {
  const lines = requestedLines(selection, summary);
  const requested = new Map(),
    available = new Map(summary.variants.map((v) => [v.variantId, v.quantity]));
  for (const line of lines) {
    if (!positive(line.variantId) || !positive(line.quantity) || requested.has(line.variantId))
      throw Error("Invalid or duplicate offload variant");
    if (line.quantity > (available.get(line.variantId) ?? 0)) throw Error("Insufficient matching receiving sack stock");
    requested.set(line.variantId, line.quantity);
  }
  return requested;
}

function moveReceivingRanges(sack, toLocationId, requested) {
  const allocation = new Map(sack.allocation.lines.map((l) => [l.rowNumber, l]));
  const batches = [],
    moved = [],
    totals = new Map();
  let movedQuantity = 0,
    movedValue = 0n;
  for (const r of [...sack.batches].sort((a, b) => a.rowNumber - b.rowNumber || a.offset - b.offset)) {
    const wanted = requested.get(r.variantId) ?? 0;
    if (r.status !== "receiving" || !wanted) {
      batches.push({ ...r });
      continue;
    }
    const qty = Math.min(wanted, r.quantity);
    const value = micros(retailSackRangeCost(allocation.get(r.rowNumber), r.offset, qty));
    const next = { ...r, locationId: toLocationId, status: "available", quantity: qty };
    moved.push({ ...next, value: fixed(value) });
    batches.push(next);
    if (qty < r.quantity) batches.push({ ...r, offset: r.offset + qty, quantity: r.quantity - qty });
    requested.set(r.variantId, wanted - qty);
    const t = totals.get(r.variantId) ?? { variantId: r.variantId, quantity: 0, value: 0n };
    t.quantity = add(t.quantity, qty);
    t.value += value;
    totals.set(r.variantId, t);
    movedQuantity = add(movedQuantity, qty);
    movedValue += value;
  }
  if ([...requested.values()].some((v) => v !== 0)) throw Error("Offload plan did not consume the requested pieces");
  return { batches, moved, totals, movedQuantity, movedValue };
}

/** Input is a complete, validated submitted sack, never aggregate inventory. */
export function summarizeSackOffload(sackId, sack) {
  const { remainingQuantity, receiving, priorQuantity, prior, variants } = sumOffloadRanges(sackId, sack);
  if (receiving + prior !== micros(sack.baseTotal) || add(remainingQuantity, priorQuantity) !== sack.quantity)
    throw Error("Offload source does not reconcile");
  const state = verifyOffloadState(sack, priorQuantity, prior);
  return {
    remainingQuantity,
    remainingValue: fixed(receiving),
    priorQuantity,
    priorValue: fixed(prior),
    destinationLocationId: state?.destinationLocationId ?? null,
    variants: [...variants.values()]
      .sort((a, b) => a.variantId - b.variantId)
      .map((v) => ({ ...v, value: fixed(v.value) })),
  };
}
/** Full or partial offload in one pass through the immutable piece ranges. */
export function planSackOffload(sackId, sack, toLocationId, selection) {
  if (!positive(toLocationId) || toLocationId === sack.locationId)
    throw Error("Choose a different destination location");
  const summary = summarizeSackOffload(sackId, sack);
  if (summary.destinationLocationId !== null && summary.destinationLocationId !== toLocationId)
    throw Error("This sack already has a main offload destination");
  const requested = offloadQuantities(selection, summary);
  const { batches, moved, totals, movedQuantity, movedValue } = moveReceivingRanges(sack, toLocationId, requested);
  const prior = micros(summary.priorValue),
    cumulative = prior + movedValue;
  return {
    batches,
    moved,
    transfers: [...totals.values()]
      .sort((a, b) => a.variantId - b.variantId)
      .map((t) => ({ ...t, value: fixed(t.value) })),
    movedQuantity,
    movedValue: fixed(movedValue),
    remainingQuantity: summary.remainingQuantity - movedQuantity,
    remainingValue: fixed(micros(summary.remainingValue) - movedValue),
    cumulativeQuantity: add(summary.priorQuantity, movedQuantity),
    cumulativeValue: fixed(cumulative),
    cumulativeBookedValue: fixed(cents(cumulative), 2),
    bookedValue: fixed(cents(cumulative) - cents(prior), 2),
  };
}
