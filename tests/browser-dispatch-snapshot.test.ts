import { expect, it } from "vitest";
import { browserDispatchScanFingerprint as digest } from "../server/offline/browserSync/browserDispatchScanFingerprint";
const batch = {
  id: 1,
  companyId: 2,
  customerId: 3,
  status: "DRAFT",
  priceMode: "PER_BALE",
  currency: "USD",
  proformaId: 4,
  batchNumber: "T",
  batchDate: "2026-01-01",
  destination: "D",
};
const ride = {
  id: 5,
  status: "LOADING",
  rideNumber: 1,
  driverName: "Driver",
  truckPlate: "P",
  reopenedAt: new Date(0),
};
const a = { id: 8, articleCode: "A", quantity: 1, pricePerBale: "10" },
  b = { ...a, id: 7, articleCode: "B" };
it("keeps ordered scans stable but binds destination, proforma value and ride history", () => {
  const hash = digest(batch, ride, [a, b]);
  expect(hash).toBeTruthy();
  expect(
    digest({ ...batch, status: "LOADING" }, { ...ride, status: "DRAFT", reopenedAt: new Date(0).toISOString() }, [b, a])
  ).toBe(hash);
  for (const changed of [
    digest({ ...batch, priceMode: "PER_KG" }, ride, [a, b]),
    digest(batch, { ...ride, destination: "Other" }, [a, b]),
    digest(batch, { ...ride, dispatchedAt: new Date() }, [a, b]),
    digest(batch, ride, [{ ...a, quantity: 3 }, b]),
  ]) {
    expect(changed).toBeTruthy();
    expect(changed).not.toBe(hash);
  }
  expect(digest({ ...batch, proformaId: null }, ride, [])).toBeTruthy();
});
it.each([
  null,
  [],
  { id: 0 },
  { companyId: 1e9 },
  { customerId: 1.5 },
  { status: "CLOSED" },
  { finalOrderId: 1 },
  { cancelledAt: "today" },
  { priceMode: "FIXED" },
  { currency: "EUR" },
  { proformaId: -1 },
])("rejects invalid batch %o", (patch) => {
  expect(digest(!patch || Array.isArray(patch) ? patch : { ...batch, ...patch }, ride, [a])).toBeNull();
});
it("refuses invalid rides and inconsistent lines", () => {
  for (const patch of [{ id: 0 }, { status: "SOLD" }, { reopenedAt: "invalid" }])
    expect(digest(batch, { ...ride, ...patch }, [a])).toBeNull();
  for (const rows of [
    [],
    Array(2001).fill(a),
    [a, a],
    [null],
    [{ ...a, articleCode: null }],
    [{ ...a, quantity: 0.5 }],
    [{ ...a, pricePerBale: 2 }],
  ])
    expect(digest(batch, ride, rows)).toBeNull();
});
