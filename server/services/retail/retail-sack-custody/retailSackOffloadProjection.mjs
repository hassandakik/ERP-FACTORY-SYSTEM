import { projectSackReceipt, stockValue12 } from "./retailSackReceiptProjection.mjs";
const S = 1000000n;
const centsScale = 10000000000n;
const micros = (s) => {
  if (typeof s !== "string" || !/^\d{1,14}(?:\.\d{1,6})?$/.test(s)) throw Error("Invalid aggregate stock decimal");
  const [w, f = ""] = s.split(".");
  return BigInt(w) * S + BigInt(f.padEnd(6, "0"));
};
const fixed = (v, n) => {
  const d = 10n ** BigInt(n),
    a = v < 0n ? -v : v;
  return (v < 0n ? "-" : "") + a / d + "." + (a % d).toString().padStart(n, "0");
};
const delta = (s) => {
  if (typeof s !== "string" || !/^-?\d+\.\d{12}$/.test(s)) throw Error("Invalid inventory delta");
  return BigInt(s.replace(".", ""));
};
const abs = (v) => (v < 0n ? -v : v);
const roundedCents = (v) => (v < 0n ? -((-v + centsScale / 2n) / centsScale) : (v + centsScale / 2n) / centsScale);

function remainingAverage(after, remaining) {
  // A final six-decimal weighted-average residual may be less than half a cent.
  // Refuse material shortfalls, rather than transfer value from other receipts.
  if ((remaining < 0n || after === 0n) && abs(remaining) >= centsScale / 2n)
    throw Error("Aggregate receiving value disagrees with exact sack allocation");
  const average = after === 0n || remaining <= 0n ? 0n : (remaining + after / 2n) / after;
  if (average > 10n ** 20n - 1n) throw Error("Offload average exceeds database precision");
  return average;
}

/** Move original allocated value, not current weighted-average unit cost. */
export function projectSackOffload(source, destination, quantity, value) {
  if (!Number.isSafeInteger(quantity) || quantity < 1) throw Error("Invalid offload quantity");
  const q = micros(source.quantity),
    a = micros(source.averageCost),
    moved = BigInt(quantity) * S,
    v = micros(value) * S;
  if (q < moved) throw Error("Insufficient aggregate receiving stock");
  const after = q - moved,
    original = stockValue12(q, a, source.exactValue),
    remaining = original - v;
  const average = remainingAverage(after, remaining);
  const src = {
    quantity: fixed(after, 6),
    averageCost: fixed(average, 6),
    valueDelta: fixed(source.exactValue === undefined ? after * average - original : -v, 12),
  };
  return {
    source: src,
    destination: projectSackReceipt(
      destination.quantity,
      destination.averageCost,
      quantity,
      value,
      destination.exactValue
    ),
  };
}
export function reconcileSackOffload(projections, value) {
  let source = 0n,
    destination = 0n;
  for (const p of projections) {
    source += delta(p.source.valueDelta);
    destination += delta(p.destination.valueDelta);
  }
  const expected = micros(value) * S;
  if (
    roundedCents(source) !== roundedCents(-expected) ||
    roundedCents(destination) !== roundedCents(expected) ||
    roundedCents(source + destination) !== 0n
  )
    throw Error("Offload cannot reconcile exact cost to aggregate inventory");
  return {
    sourceDelta: fixed(source, 12),
    destinationDelta: fixed(destination, 12),
    combinedDelta: fixed(source + destination, 12),
  };
}
