/**
 * The amounts of a closed truck are taken only from evidence that still
 * agrees: the signed scans, the loading's bales and the live scans.
 */
import { describe, expect, it } from "vitest";

import {
  createDispatchTripFinancialSource,
  DispatchFinancialSourceError,
  type DispatchSourceInput,
} from "../server/services/factory/dispatchTripFinancialSource";
import {
  applyContainerCharges,
  linkedRowsCoverEveryLine,
} from "../server/routes/containers/purchaseOrderDetailCharges";

const scan = (over: Record<string, unknown> = {}) => ({
  scanId: "200",
  baleId: 42,
  baleReference: "BALE-42",
  articleCode: "A100",
  productName: "Shirts",
  weightKg: "12.500",
  ...over,
});
const bale = (over: Partial<DispatchSourceInput["orderBales"][number]> = {}) => ({
  baleId: 42,
  baleReference: "BALE-42",
  articleCode: "A100",
  productName: "Shirts",
  weightKg: "12.500",
  priceUsed: "9.50",
  ...over,
});
const source = (over: Partial<DispatchSourceInput> = {}): DispatchSourceInput => ({
  companyId: 1,
  orderId: 101,
  dispatchId: 17,
  customerId: 9,
  closureHistoryId: "24",
  closureRevision: 2,
  manifestFingerprint: "a".repeat(64),
  manifest: [scan()],
  orderBales: [bale()],
  activeScans: [{ scanId: "200", baleId: 42, dispatchId: "17" }],
  ...over,
});

function refusal(over: Partial<DispatchSourceInput>) {
  try {
    createDispatchTripFinancialSource(source(over));
  } catch (error) {
    if (error instanceof DispatchFinancialSourceError) return [error.code, error.message];
    throw error;
  }
  return ["ACCEPTED", ""];
}

describe("the evidence behind a truck's amounts", () => {
  it("takes the product name from the loading, or from the signed scan when the loading has none", () => {
    const nameOf = (over: Partial<DispatchSourceInput>) =>
      createDispatchTripFinancialSource(source(over)).bales[0].productName;
    expect(nameOf({})).toBe("Shirts");
    expect(nameOf({ orderBales: [bale({ productName: null })], manifest: [scan({ productName: "Coats" })] })).toBe(
      "Coats"
    );
    expect(refusal({ orderBales: [bale({ productName: null })], manifest: [scan({ productName: null })] })).toEqual([
      "MANIFEST_INVALID",
      "Bale product name is missing",
    ]);
  });

  it.each<[string, Partial<DispatchSourceInput>, string, string]>([
    ["no order", { orderId: 0 }, "FINANCIAL_SOURCE_UNAVAILABLE", "Invalid company, order, trip, customer"],
    ["no closure", { closureHistoryId: "" }, "MANIFEST_INVALID", "Closure reference or fingerprint is invalid"],
    ["no fingerprint", { manifestFingerprint: "short" }, "MANIFEST_INVALID", "Closure reference or fingerprint"],
    ["a bale listed twice", { orderBales: [bale(), bale()] }, "LOADING_CHANGED", "invalid or repeated bale IDs"],
    ["a broken saved scan", { manifest: [null] }, "MANIFEST_INVALID", "Closure contains an invalid saved scan"],
    ["a scan without a bale", { manifest: [scan({ baleId: 0 })] }, "MANIFEST_INVALID", "invalid or duplicate barcode"],
    ["another reference", { manifest: [scan({ baleReference: "B-9" })] }, "LOADING_CHANGED", "Bale reference differs"],
    ["no reference", { manifest: [scan({ baleReference: 7 })] }, "LOADING_CHANGED", "Bale reference differs"],
    ["another article", { manifest: [scan({ articleCode: "B200" })] }, "LOADING_CHANGED", "Bale article differs"],
    ["a weight that is no number", { manifest: [scan({ weightKg: null })] }, "MANIFEST_INVALID", "must be a non-neg"],
    ["a too precise weight", { manifest: [scan({ weightKg: "12.5001" })] }, "MANIFEST_INVALID", "invalid precision"],
    [
      "an extra live scan",
      { activeScans: [...source().activeScans, { scanId: "201", baleId: 43, dispatchId: "17" }] },
      "SCANS_CHANGED",
      "currently active trip scans differ",
    ],
    [
      "a repeated live scan",
      { activeScans: [...source().activeScans, ...source().activeScans] },
      "SCANS_CHANGED",
      "Live dispatch contains invalid or repeated scans",
    ],
    [
      "a scan on another truck",
      { activeScans: [{ scanId: "200", baleId: 42, dispatchId: "18" }] },
      "SCANS_CHANGED",
      "A scan is assigned to a different dispatch",
    ],
  ])("refuses %s", (_case, over, code, message) => {
    const [actualCode, actualMessage] = refusal(over);
    expect(actualCode).toBe(code);
    expect(actualMessage).toContain(message);
  });
});

describe("the charges shown on a purchase order", () => {
  it("shows a container's charges by name as positive amounts and ignores names it does not know", () => {
    const zero = {
      freight: "0",
      surcharge: "0",
      fumigation: "0",
      documentCharges: "0",
      discount: "0",
      otherCharges: "0",
    };
    applyContainerCharges(zero, [
      { chargeType: "Freight", amount: "12.50" },
      { chargeType: "Discount", amount: "-3" },
      { chargeType: "toString", amount: "99" },
    ]);
    expect(zero).toEqual({
      freight: "12.5",
      surcharge: "0",
      fumigation: "0",
      documentCharges: "0",
      discount: "3",
      otherCharges: "0",
    });
  });

  it("treats a linked order as complete only when every line has its own link", () => {
    const rows = [{ localLineId: 1 }, { localLineId: 2 }];
    expect(linkedRowsCoverEveryLine(rows, 2, 2)).toBe(true);
    expect(linkedRowsCoverEveryLine([], 0, 0)).toBe(false);
    expect(linkedRowsCoverEveryLine(rows, 3, 2)).toBe(false);
    expect(linkedRowsCoverEveryLine(rows, 2, 3)).toBe(false);
    expect(linkedRowsCoverEveryLine([rows[0], rows[0]], 2, 2)).toBe(false);
  });
});
