import { describe, expect, it } from "vitest";
import { formatLocationSalesTotal } from "./locationSalesDisplay";
import type { LocationSales } from "./types";

const row: LocationSales = {
  locationId: 1,
  locationName: "Shop",
  locationCode: "SHOP",
  totalQuantity: 2,
  totalTransactions: 2,
  totalSales: 106.15,
  nativeSales: { ZMW: { amount: "2000.00", usdCovered: "96.15" } },
};
const context = (selectedCurrency: string, exchangeRate: number | null) => ({
  selectedCurrency,
  exchangeRate,
  convertToDisplay: (usd: number) => (exchangeRate == null ? Number.NaN : usd * exchangeRate),
  formatAmount: (usd: number) => "$" + usd.toFixed(2),
});

describe("Analytics location currency totals", () => {
  it("uses the exact posted Kwacha and converts only the residual USD", () => {
    expect(formatLocationSalesTotal([row], context("ZMW", 21.9))).toBe("K2,219.00");
    expect(formatLocationSalesTotal([row], context("USD", 21.9))).toBe("$106.15");
  });
  it("rounds uncovered USD transactions individually, including USD-only locations", () => {
    const mixed = { ...row, totalSales: 96.18, usdSales: { ZMW: { "0.01": 3 }, CFA: { "96.15": 1, "0.01": 3 } } };
    expect(formatLocationSalesTotal([mixed], context("ZMW", 20.8))).toBe("K2,000.63");
    const usdOnly = {
      ...mixed,
      totalSales: 0.03,
      nativeSales: undefined,
      usdSales: { ZMW: { "0.01": 3 }, CFA: { "0.01": 3 } },
    };
    expect(formatLocationSalesTotal([usdOnly], context("ZMW", 20.8))).toBe("K0.63");
    expect(formatLocationSalesTotal([mixed, usdOnly], context("ZMW", 20.8))).toBe("K2,001.26");
  });
  it("refuses a local total when original amounts or complete transaction evidence are missing", () => {
    const incomplete = { ...row, usdSales: { ZMW: {}, CFA: {} } };
    expect(formatLocationSalesTotal([incomplete], context("ZMW", 20.8))).toBe("—");
    const unresolved = { ...row, unresolvedLocalSales: { ZMW: 1 } };
    expect(formatLocationSalesTotal([unresolved], context("ZMW", 20.8))).toBe("—");
    expect(formatLocationSalesTotal([unresolved], context("USD", 20.8))).toBe("$106.15");
  });
  it("uses original CFA from an older posting rather than the current rate", () => {
    const cfa = { ...row, totalSales: 66.12, nativeSales: { CFA: { amount: "40000", usdCovered: "66.12" } } };
    expect(formatLocationSalesTotal([cfa], context("CFA", 600))).toContain("40,000");
  });
  it("preserves a signed native net even when the USD net has the opposite sign", () => {
    // USD 100 at 20 and a USD -95 return at 25: USD +5, ZMW -375.
    const cached = { ...row, totalSales: 5, nativeSales: { ZMW: { amount: "-375", usdCovered: "5" } } };
    expect(formatLocationSalesTotal([cached], context("ZMW", 21.9))).toBe("K-375.00");
    expect(formatLocationSalesTotal([cached], context("USD", 21.9))).toBe("$5.00");
    const detailed = { ...cached, usdSales: { ZMW: {}, CFA: { "100": 1, "-95": 1 } } };
    expect(formatLocationSalesTotal([detailed], context("ZMW", 21.9))).toBe("K-375.00");
    expect(formatLocationSalesTotal([{ ...cached, totalSales: 15 }], context("ZMW", 21.9))).toBe("K-156.00");
  });
  it("preserves the opposite-sign CFA net on cached and detailed rollups", () => {
    const cached = { ...row, totalSales: 5, nativeSales: { CFA: { amount: "-1750", usdCovered: "5" } } };
    expect(formatLocationSalesTotal([cached], context("CFA", 600))).toBe("CFA -1,750");
    const detailed = { ...cached, usdSales: { ZMW: { "100": 1, "-95": 1 }, CFA: {} } };
    expect(formatLocationSalesTotal([detailed], context("CFA", 600))).toBe("CFA -1,750");
  });
  it("does not combine unlike currencies when a conversion rate is unavailable", () => {
    expect(formatLocationSalesTotal([row], context("ZMW", null))).toBe("—");
  });
});
