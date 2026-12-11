import { describe, expect, it } from "vitest";
import { formatPostedSaleDisplay, formatPostedSalesTotal } from "./postedSalesDisplay";

const view = (selectedCurrency: string, exchangeRate: number | null) => ({
  selectedCurrency,
  exchangeRate,
  convertToDisplay: (value: number) => exchangeRate == null ? Number.NaN : value * exchangeRate,
  formatAmount: (value: number) => `$${value.toFixed(2)}`,
});

describe("shared POS/Analytics display currency", () => {
  it("switches an exact historical Kwacha sale to USD and back", () => {
    const sale = { currency: "ZMW", totalAmount: 96.15, exchangeRate: "20.8", nativeZmwTotal: "2000.00" };
    expect(formatPostedSaleDisplay(sale, view("ZMW", 21.9))).toBe("K2,000.00");
    expect(formatPostedSaleDisplay(sale, view("USD", 21.9))).toBe("$96.15");
    expect(formatPostedSaleDisplay(sale, view("ZMW", 21.9))).toBe("K2,000.00");
  });
  it("preserves the original CFA amount and uses stored USD when toggled", () => {
    const sale = { currency: "CFA", totalAmount: 66.12, exchangeRate: "605", nativeZmwTotal: "40000" };
    expect(formatPostedSaleDisplay(sale, view("CFA", 600))).toContain("40,000");
    expect(formatPostedSaleDisplay(sale, view("USD", 600))).toBe("$66.12");
    expect(formatPostedSalesTotal([sale, { currency: "USD", totalAmount: 10 }], view("CFA", 600))).toContain("46,000");
  });
  it("uses the historical rate when the native amount is not recorded", () => {
    expect(formatPostedSaleDisplay({ currency: "ZMW", totalAmount: 100, exchangeRate: "20.8" }, view("ZMW", 21.9))).toBe("K2,080.00");
  });
  it("does not mix known native amounts and unavailable conversion", () => {
    const sales = [{ currency: "CFA", totalAmount: 66.12, nativeZmwTotal: "40000" }, { totalAmount: 10 }];
    expect(formatPostedSalesTotal(sales, view("CFA", null))).toBe("—");
  });
});
