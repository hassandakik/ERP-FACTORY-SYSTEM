import { describe, expect, it } from "vitest";
import { browserDispatchScanFingerprint } from "../server/offline/browserSync/browserDispatchScanFingerprint";

const batch = (over: Record<string, unknown> = {}) => ({
  id: 1,
  companyId: 2,
  customerId: 3,
  status: "DRAFT",
  finalOrderId: null,
  cancelledAt: null,
  priceMode: "PER_BALE",
  currency: "USD",
  proformaId: 9,
  batchNumber: "B-1",
  batchDate: "2026-05-01",
  destination: "Kinshasa",
  scannedCount: 4,
  ...over,
});
const ride = (over: Record<string, unknown> = {}) => ({
  id: 5,
  status: "LOADING",
  rideNumber: 1,
  truckPlate: "AB-1",
  driverName: "D",
  reopenedAt: null,
  dispatchedAt: null,
  ...over,
});
const line = (over: Record<string, unknown> = {}) => ({
  id: 11,
  articleCode: "ART",
  quantity: 4,
  pricePerBale: "10.00",
  ...over,
});

describe("browserDispatchScanFingerprint", () => {
  it("hashes the stable identity and ignores mutable scan totals and line order", () => {
    const lines = [line(), line({ id: 12, articleCode: "ART2" })];
    const a = browserDispatchScanFingerprint(batch(), ride(), lines);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(
      browserDispatchScanFingerprint(
        batch({ scannedCount: 9, status: "LOADING" }),
        ride({ status: "DRAFT" }),
        [...lines].reverse()
      )
    ).toBe(a);
    expect(
      browserDispatchScanFingerprint(
        batch(),
        ride({
          destination: "Goma",
          reopenedAt: new Date("2026-05-02T00:00:00Z"),
          dispatchedAt: "2026-05-03T00:00:00Z",
        }),
        lines
      )
    ).not.toBe(a);
    expect(browserDispatchScanFingerprint(batch({ proformaId: null, priceMode: "PER_KG" }), ride(), [])).toMatch(
      /^[0-9a-f]{64}$/
    );
  });

  it.each([
    ["non-object batch", "x", ride(), [line()]],
    ["array ride", batch(), [], [line()]],
    ["bad batch id", batch({ id: 0 }), ride(), [line()]],
    ["bad company", batch({ companyId: "2" }), ride(), [line()]],
    ["bad customer", batch({ customerId: 1e9 }), ride(), [line()]],
    ["bad ride id", batch(), ride({ id: 1.5 }), [line()]],
    ["closed batch", batch({ status: "DISPATCHED" }), ride(), [line()]],
    ["closed ride", batch(), ride({ status: "DONE" }), [line()]],
    ["finalized batch", batch({ finalOrderId: 4 }), ride(), [line()]],
    ["cancelled batch", batch({ cancelledAt: "2026-01-01" }), ride(), [line()]],
    ["unknown price mode", batch({ priceMode: "FLAT" }), ride(), [line()]],
    ["non-USD batch", batch({ currency: "CDF" }), ride(), [line()]],
    ["bad proforma", batch({ proformaId: -1 }), ride(), [line()]],
    ["proforma without lines", batch(), ride(), []],
    [
      "too many lines",
      batch(),
      ride(),
      Array.from({ length: 2001 }, (_, i) => line({ id: i + 1, articleCode: `A${i}` })),
    ],
    ["bad line id", batch(), ride(), [line({ id: 0 })]],
    ["missing article", batch(), ride(), [line({ articleCode: 3 })]],
    ["fractional quantity", batch(), ride(), [line({ quantity: 1.5 })]],
    ["numeric price", batch(), ride(), [line({ pricePerBale: 10 })]],
    ["duplicate article", batch(), ride(), [line(), line({ id: 12 })]],
    ["null line", batch(), ride(), [null]],
  ])("refuses %s", (_label, b, r, lines) => {
    expect(browserDispatchScanFingerprint(b, r, lines)).toBeNull();
  });

  it("refuses an unreadable timestamp", () => {
    expect(browserDispatchScanFingerprint(batch(), ride({ reopenedAt: "not a date" }), [line()])).toBeNull();
  });
});
