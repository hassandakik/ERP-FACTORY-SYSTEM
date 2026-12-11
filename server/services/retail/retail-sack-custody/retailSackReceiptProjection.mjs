/** Exact six-decimal receiving projection; the stored per-sack allocation remains authoritative. */
const SCALE = 1000000n;
const MAX = 10n ** 20n - 1n;
function micros(v) {
  if (typeof v !== "string" || !/^\d{1,14}(?:\.\d{1,6})?$/.test(v)) throw Error("Invalid non-negative stock decimal");
  const [whole, fraction = ""] = v.split(".");
  return BigInt(whole) * SCALE + BigInt(fraction.padEnd(6, "0"));
}
function fixed(v, scale = 6) {
  const divisor = 10n ** BigInt(scale);
  const sign = v < 0n ? "-" : "";
  const n = v < 0n ? -v : v;
  return sign + n / divisor + "." + (n % divisor).toString().padStart(scale, "0");
}
function roundRatio(n, d) {
  if (d <= 0n || n < 0n) throw Error("Invalid stock ratio");
  return (n + d / 2n) / d;
}
export function stockValue12(quantityMicros, averageMicros, exactValue) {
  if (exactValue === undefined) return quantityMicros * averageMicros;
  if (typeof exactValue !== "string" || !/^\d{1,28}(?:\.\d{1,12})?$/.test(exactValue))
    throw Error("Invalid exact inventory value");
  const [w, f = ""] = exactValue.split(".");
  return BigInt(w) * 10n ** 12n + BigInt(f.padEnd(12, "0"));
}
/** Products of quantity and unit cost are kept at twelve decimal places. */
export function projectSackReceipt(beforeQuantity, beforeAverage, addedQuantity, addedValue, exactValue) {
  if (!Number.isSafeInteger(addedQuantity) || addedQuantity <= 0) throw Error("Invalid sack quantity");
  return projectStockReceipt(beforeQuantity, beforeAverage, addedQuantity, addedValue, exactValue);
}
export function projectStockReceipt(beforeQuantity, beforeAverage, addedQuantity, addedValue, exactValue) {
  if (!Number.isFinite(addedQuantity) || addedQuantity <= 0 || addedQuantity !== Number(addedQuantity.toFixed(6)))
    throw Error("Invalid stock quantity");
  const q = micros(beforeQuantity),
    a = micros(beforeAverage),
    value = micros(addedValue);
  const after = q + micros(addedQuantity.toFixed(6));
  const original = stockValue12(q, a, exactValue);
  const average = roundRatio(original + value * SCALE, after);
  if (after > MAX || average > MAX) throw Error("Sack stock exceeds database numeric precision");
  return {
    quantity: fixed(after),
    averageCost: fixed(average),
    valueDelta: fixed(exactValue === undefined ? after * average - original : value * SCALE, 12),
  };
}
/** Reconcile the aggregate projection with the actual journal at ledger cents.
 * Never silently capitalize a rounding difference. */
export function reconcileSackReceipt(deltas, total) {
  let delta = 0n;
  for (const s of deltas) {
    if (typeof s !== "string" || !/^-?\d+\.\d{12}$/.test(s)) throw Error("Invalid projected stock delta");
    const negative = s.startsWith("-");
    const [w, f] = s.replace(/^-/, "").split(".");
    delta += (negative ? -1n : 1n) * (BigInt(w) * SCALE * SCALE + BigInt(f));
  }
  const cent = 10n ** 10n;
  const rounded = delta < 0n ? -roundRatio(-delta, cent) : roundRatio(delta, cent);
  const booked = roundRatio(micros(total) * SCALE, cent);
  if (rounded !== booked)
    throw Error("Aggregate inventory precision cannot reconcile the sack; exact batch valuation integration required");
  return { projectedDelta: fixed(delta, 12), bookedValue: fixed(booked, 2) };
}
