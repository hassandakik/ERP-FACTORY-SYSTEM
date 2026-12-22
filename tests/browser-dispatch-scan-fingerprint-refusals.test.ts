/**
 * Fingerprint that lets queued offline dispatch-batch scans apply in order
 * (server/offline/browserSync/browserDispatchScanFingerprint.ts).
 *
 * The fingerprint must be stable across the mutable scan totals and the
 * DRAFT -> LOADING transition, change when an identity, destination,
 * timestamp or proforma quantity/price changes, and be null for any batch,
 * ride or proforma line the browser must not apply against.
 */
import { describe, expect, it } from "vitest";
import { browserDispatchScanFingerprint } from "../server/offline/browserSync/browserDispatchScanFingerprint";

const batch = (overrides: Record<string, unknown> = {}) => ({
  id: 11,
  companyId: 3,
  customerId: 7,
  proformaId: 21,
  batchNumber: "DB-1",
  batchDate: "2026-12-01",
  currency: "USD",
  priceMode: "PER_BALE",
  destination: "Lusaka",
  status: "DRAFT",
  finalOrderId: null,
  cancelledAt: null,
  scannedQty: 0,
  ...overrides,
});
const ride = (overrides: Record<string, unknown> = {}) => ({
  id: 5,
  rideNumber: 1,
  truckPlate: "ABC 123",
  driverName: "Driver",
  destination: "Lusaka",
  status: "DRAFT",
  reopenedAt: null,
  dispatchedAt: null,
  ...overrides,
});
const line = (overrides: Record<string, unknown> = {}) => ({
  id: 31,
  articleCode: "ART-A",
  quantity: 10,
  pricePerBale: "12.50",
  ...overrides,
});

describe("browserDispatchScanFingerprint", () => {
  it("returns a stable hash that ignores scan totals, status moves and line order", () => {
    const first = browserDispatchScanFingerprint(batch(), ride(), [line(), line({ id: 32, articleCode: "ART-B" })]);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(
      browserDispatchScanFingerprint(batch({ status: "LOADING", scannedQty: 4 }), ride({ status: "LOADING" }), [
        line({ id: 32, articleCode: "ART-B" }),
        line(),
      ])
    ).toBe(first);
  });

  it("changes when the destination, a timestamp or a proforma price changes", () => {
    const base = browserDispatchScanFingerprint(batch(), ride(), [line()]);
    const variants = [
      browserDispatchScanFingerprint(batch({ destination: "Ndola" }), ride(), [line()]),
      browserDispatchScanFingerprint(batch(), ride({ destination: undefined }), [line()]),
      browserDispatchScanFingerprint(batch(), ride({ reopenedAt: new Date("2026-12-02T10:00:00Z") }), [line()]),
      browserDispatchScanFingerprint(batch(), ride({ dispatchedAt: "2026-12-02T10:00:00Z" }), [line()]),
      browserDispatchScanFingerprint(batch(), ride(), [line({ pricePerBale: "13.00" })]),
    ];
    for (const variant of variants) {
      expect(variant).toMatch(/^[0-9a-f]{64}$/);
      expect(variant).not.toBe(base);
    }
  });

  it("treats a Date and its ISO string timestamp as the same ride", () => {
    expect(
      browserDispatchScanFingerprint(batch(), ride({ reopenedAt: new Date("2026-12-02T10:00:00Z") }), [line()])
    ).toBe(browserDispatchScanFingerprint(batch(), ride({ reopenedAt: "2026-12-02T10:00:00.000Z" }), [line()]));
  });

  it("accepts a per-kg batch without a proforma and no lines", () => {
    expect(browserDispatchScanFingerprint(batch({ priceMode: "PER_KG", proformaId: null }), ride(), [])).toMatch(
      /^[0-9a-f]{64}$/
    );
  });

  it.each([
    ["a non-object batch", null, ride()],
    ["an array batch", [batch()], ride()],
    ["a batch without a positive id", batch({ id: 0 }), ride()],
    ["a batch id beyond the safe range", batch({ id: 1e9 }), ride()],
    ["a batch without a company", batch({ companyId: "3" }), ride()],
    ["a batch without a customer", batch({ customerId: 1.5 }), ride()],
    ["a ride without an id", batch(), ride({ id: undefined })],
    ["a closed batch", batch({ status: "DISPATCHED" }), ride()],
    ["a closed ride", batch(), ride({ status: "DISPATCHED" })],
    ["an invoiced batch", batch({ finalOrderId: 9 }), ride()],
    ["a cancelled batch", batch({ cancelledAt: "2026-12-02" }), ride()],
    ["an unknown price mode", batch({ priceMode: "PER_UNIT" }), ride()],
    ["a non-USD batch", batch({ currency: "ZMW" }), ride()],
    ["an invalid proforma id", batch({ proformaId: -1 }), ride()],
  ])("refuses %s", (_label, rawBatch, rawRide) => {
    expect(browserDispatchScanFingerprint(rawBatch, rawRide, [line()])).toBeNull();
  });

  it("refuses a proforma batch without lines and more than 2,000 lines", () => {
    expect(browserDispatchScanFingerprint(batch(), ride(), [])).toBeNull();
    const many = Array.from({ length: 2001 }, (_, index) => line({ id: index + 1, articleCode: `A${index}` }));
    expect(browserDispatchScanFingerprint(batch(), ride(), many)).toBeNull();
  });

  it.each([
    ["a line without a positive id", [line({ id: 0 })]],
    ["a line without an article code", [line({ articleCode: 5 })]],
    ["a fractional quantity", [line({ quantity: 1.5 })]],
    ["a numeric price", [line({ pricePerBale: 12.5 })]],
    ["a non-object line", ["ART-A"]],
    ["duplicate article codes", [line(), line({ id: 32 })]],
  ])("refuses %s", (_label, lines) => {
    expect(browserDispatchScanFingerprint(batch(), ride(), lines)).toBeNull();
  });

  it("refuses a ride whose timestamp cannot be read", () => {
    expect(browserDispatchScanFingerprint(batch(), ride({ dispatchedAt: "not a date" }), [line()])).toBeNull();
  });
});
