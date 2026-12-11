import { describe, expect, it } from "vitest";
import { formatLocationSalesTotal } from "./locationSalesDisplay";
import type { LocationSales } from "./types";

const row: LocationSales = {
  locationId: 1, locationName: "Shop", locationCode: "SHOP", totalQuantity: 2, totalTransactions: 2,
  totalSales: 106.15, nativeSales: { ZMW: { amount: "2000.00", usdCovered: "96.15" } },
};
const context = (selectedCurrency: string, exchangeRate: number | null) => ({
  selectedCurrency, exchangeRate,
  convertToDisplay: (usd: number) => exchangeRate == null ? Number.NaN : usd * exchangeRate,
  formatAmount: (usd: number) => "$" + usd.toFixed(2),
});

describe("Analytics location currency totals", () => {
  it("uses the exact posted Kwacha and converts only the residual USD", () => {
    expect(formatLocationSalesTotal([row], context("ZMW", 21.9))).toBe("K2,219.00");
    expect(formatLocationSalesTotal([row], context("USD", 21.9))).toBe("$106.15");
  });
  it("uses original CFA from an older posting rather than the current rate", () => {
    const cfa = { ...row, totalSales: 66.12, nativeSales: { CFA: { amount: "40000", usdCovered: "66.12" } } };
    expect(formatLocationSalesTotal([cfa], context("CFA", 600))).toContain("40,000");
  });
  it("does not combine unlike currencies when a conversion rate is unavailable", () => {
    expect(formatLocationSalesTotal([row], context("ZMW", null))).toBe("—");
  });
});
