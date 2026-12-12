/** Allocation v1: frozen USD goods-weighted billable charges; discounts
 * weighted by gross after charges. Cumulative floor differences conserve
 * every booked cent across the entire trip, independent of receipt order.
 * Internal Factory expenses are never charged to the Retail supplier. */
const cents = (raw) => {
  if (typeof raw !== "string" || !/^\d{1,14}(?:\.\d{1,2}0*)?$/.test(raw)) throw Error("Invalid frozen trip money");
  const [w, f = ""] = raw.split(".");
  return BigInt(w) * 100n + BigInt(f.padEnd(2, "0").slice(0, 2));
};
const fixed = (n) => n / 100n + "." + (n % 100n).toString().padStart(2, "0");
const sum = (xs) => xs.reduce((a, b) => a + b, 0n);
function distribute(total, weights) {
  const denominator = sum(weights);
  if (denominator === 0n) {
    if (total !== 0n) throw Error("Cannot allocate a nonzero total without weight");
    return weights.map(() => 0n);
  }
  let cumulative = 0n,
    prior = 0n;
  return weights.map((w) => {
    cumulative += w;
    const next = (total * cumulative) / denominator;
    const share = next - prior;
    prior = next;
    return share;
  });
}
function addFrozenChargeIdentity(c, seen) {
  if (!Number.isSafeInteger(c.id) || c.id < 1 || seen.has(c.id) || c.currency !== "USD")
    throw Error("Invalid frozen trip charge identity");
  seen.add(c.id);
}
function verifyFrozenCharges(source, chargeTotal, discountTotal) {
  const seen = new Set();
  let billable = 0n,
    discount = 0n;
  for (const c of source.charges) {
    addFrozenChargeIdentity(c, seen);
    const amount = cents(c.amount);
    if (c.kind === "BILLABLE") billable += amount;
    else if (c.kind === "DISCOUNT") discount += amount;
    else if (c.kind !== "INTERNAL") throw Error("Unknown frozen trip charge kind");
  }
  if (billable !== chargeTotal || discount !== discountTotal)
    throw Error("Frozen trip charge evidence does not reconcile");
}
function requireValidBales(bales, message) {
  if (
    !bales.length ||
    bales.some((b) => !Number.isSafeInteger(b.baleId) || b.baleId < 1) ||
    new Set(bales.map((b) => b.baleId)).size !== bales.length
  )
    throw Error(message);
}
export function allocateFactorySackTrip(source) {
  const bales = [...source.bales].sort((a, b) => a.baleId - b.baleId);
  requireValidBales(bales, "Invalid frozen trip bale identity");
  const goods = bales.map((b) => cents(b.lineTotal)),
    goodsTotal = sum(goods);
  const chargeTotal = cents(source.billableChargesTotal),
    discountTotal = cents(source.discountTotal),
    customerTotal = cents(source.customerTotal);
  if (
    source.currency !== "USD" ||
    goodsTotal !== cents(source.goodsSubtotal) ||
    goodsTotal + chargeTotal - discountTotal !== customerTotal
  )
    throw Error("Frozen trip amounts do not reconcile");
  verifyFrozenCharges(source, chargeTotal, discountTotal);
  const charges = distribute(chargeTotal, goodsTotal === 0n ? goods.map(() => 1n) : goods);
  const gross = goods.map((g, i) => g + charges[i]);
  if (discountTotal > sum(gross)) throw Error("Factory trip discount exceeds gross total");
  const discounts = distribute(discountTotal, gross);
  const lines = bales.map((b, i) => ({
    baleId: b.baleId,
    goodsCost: fixed(goods[i]),
    billableChargeCost: fixed(charges[i]),
    discountCost: fixed(discounts[i]),
    payableCost: fixed(gross[i] - discounts[i]),
  }));
  if (sum(lines.map((l) => cents(l.payableCost))) !== customerTotal)
    throw Error("Allocated sack payables do not reconcile");
  return lines;
}

/** Spread the original, separately posted order charge over all signed bales
 * once, not once per truck. A zero-goods order uses equal physical weights. */
export function allocateFactorySackOrderCharge(total, frozenBales) {
  const amount = cents(total),
    bales = [...frozenBales].sort((a, b) => a.baleId - b.baleId);
  requireValidBales(bales, "Invalid order charge bale membership");
  const goods = bales.map((b) => cents(b.lineTotal));
  const shares = distribute(amount, sum(goods) === 0n ? goods.map(() => 1n) : goods);
  return new Map(bales.map((b, i) => [b.baleId, fixed(shares[i])]));
}
