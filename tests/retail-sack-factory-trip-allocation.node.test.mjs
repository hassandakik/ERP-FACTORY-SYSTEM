import test from "node:test";
import assert from "node:assert/strict";
import { allocateFactorySackTrip } from "../server/services/retail/retail-sack-custody/allocateFactorySackTrip.mjs";
const base = {
  currency: "USD",
  goodsSubtotal: "300.00",
  billableChargesTotal: "30.01",
  discountTotal: "10.01",
  customerTotal: "320.00",
  bales: [
    { baleId: 3, lineTotal: "200.00" },
    { baleId: 1, lineTotal: "100.00" },
    { baleId: 2, lineTotal: "0.00" },
  ],
  charges: [
    { id: 1, currency: "USD", kind: "BILLABLE", amount: "30.01" },
    { id: 2, currency: "USD", kind: "DISCOUNT", amount: "10.01" },
    { id: 3, currency: "USD", kind: "INTERNAL", amount: "99.00" },
  ],
};
test("conserves cents and excludes internal expense regardless of bale order", () => {
  const lines = allocateFactorySackTrip(base);
  assert.deepEqual(lines, [
    { baleId: 1, goodsCost: "100.00", billableChargeCost: "10.00", discountCost: "3.33", payableCost: "106.67" },
    { baleId: 2, goodsCost: "0.00", billableChargeCost: "0.00", discountCost: "0.00", payableCost: "0.00" },
    { baleId: 3, goodsCost: "200.00", billableChargeCost: "20.01", discountCost: "6.68", payableCost: "213.33" },
  ]);
  assert.deepEqual(allocateFactorySackTrip({ ...base, bales: [...base.bales].reverse() }), lines);
});
test("allocates charges evenly on zero-value goods and handles a complete discount", () => {
  const source = {
    ...base,
    goodsSubtotal: "0",
    billableChargesTotal: "0.02",
    discountTotal: "0.02",
    customerTotal: "0",
    bales: base.bales.map((b) => ({ ...b, lineTotal: "0" })),
    charges: [
      { id: 1, currency: "USD", kind: "BILLABLE", amount: "0.02" },
      { id: 2, currency: "USD", kind: "DISCOUNT", amount: "0.02" },
    ],
  };
  const lines = allocateFactorySackTrip(source);
  assert.deepEqual(
    lines.map((l) => l.billableChargeCost),
    ["0.00", "0.01", "0.01"]
  );
  assert.deepEqual(
    lines.map((l) => l.payableCost),
    ["0.00", "0.00", "0.00"]
  );
});
test("rejects inconsistent, duplicate or foreign-currency evidence", () => {
  for (const bad of [
    { ...base, customerTotal: "321.00" },
    { ...base, goodsSubtotal: "301.00" },
    { ...base, currency: "EUR" },
    { ...base, bales: [...base.bales, base.bales[0]] },
    { ...base, charges: [...base.charges, base.charges[0]] },
    { ...base, charges: base.charges.filter((c) => c.kind !== "DISCOUNT") },
    { ...base, charges: base.charges.map((c) => ({ ...c, currency: "EUR" })) },
    { ...base, bales: base.bales.map((b) => ({ ...b, lineTotal: "100.001" })) },
  ])
    assert.throws(() => allocateFactorySackTrip(bad));
});
test("zero-charge legacy source retains original goods cost", () => {
  const lines = allocateFactorySackTrip({
    ...base,
    billableChargesTotal: "0",
    discountTotal: "0",
    customerTotal: "300",
    charges: [],
  });
  assert.deepEqual(
    lines.map((l) => l.payableCost),
    ["100.00", "0.00", "200.00"]
  );
});

test("10,000 deterministic trips preserve every cent across arbitrary bale order", () => {
  const fmt = (n) => Math.floor(n / 100) + "." + String(n % 100).padStart(2, "0");
  const parse = (s) => Number(s.replace(".", ""));
  let seed = 123456789;
  const rand = (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  };
  for (let i = 0; i < 10000; i++) {
    const n = 1 + rand(40),
      bales = Array.from({ length: n }, (_, j) => ({ baleId: j + 1, lineTotal: fmt(rand(100000)) }));
    const g = bales.reduce((sum, b) => sum + parse(b.lineTotal), 0),
      c = rand(50000),
      d = rand(g + c + 1);
    const input = {
      currency: "USD",
      goodsSubtotal: fmt(g),
      billableChargesTotal: fmt(c),
      discountTotal: fmt(d),
      customerTotal: fmt(g + c - d),
      bales,
      charges: [
        { id: 1, kind: "BILLABLE", currency: "USD", amount: fmt(c) },
        { id: 2, kind: "DISCOUNT", currency: "USD", amount: fmt(d) },
      ],
    };
    const lines = allocateFactorySackTrip(input),
      total = (k) => lines.reduce((sum, l) => sum + parse(l[k]), 0);
    assert.deepEqual(
      [total("goodsCost"), total("billableChargeCost"), total("discountCost"), total("payableCost")],
      [g, c, d, g + c - d]
    );
    assert.equal(
      lines.every((l) => parse(l.payableCost) >= 0),
      true
    );
    assert.deepEqual(lines, allocateFactorySackTrip({ ...input, bales: [...bales].reverse() }));
  }
});
