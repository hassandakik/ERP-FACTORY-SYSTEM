import { describe, expect, it } from "vitest";
import { formatSalesDetailsAmount, formatSalesDetailsTotal } from "./salesDetailsAmounts";

const currency = {
  selectedCurrency: "ZMW",
  convertToDisplay: (amount: number) => amount * 21.9,
  formatAmount: (amount: number) => `$${amount.toFixed(2)}`,
};

describe("Analytics POS sales details amounts", () => {
  it("uses the original posted Kwacha amount rather than current FX or whole-Kwacha rounding", () => {
    const sale = { currency: "ZMW", exchangeRate: "20.8", totalAmount: 96.15, nativeZmwTotal: "2000.00" };
    expect(formatSalesDetailsAmount(sale, currency)).toBe("K2,000.00");
    expect(formatSalesDetailsAmount({ ...sale, nativeZmwTotal: "1999.92" }, currency)).toBe("K1,999.92");
  });

  it("uses the POS locked-rate fallback for older vouchers with no native amount", () => {
    expect(formatSalesDetailsAmount({ currency: "ZMW", exchangeRate: "20.8", totalAmount: 100 }, currency)).toBe(
      "K2,080.00"
    );
  });

  it("sums the displayed Kwacha transaction amounts, including USD-origin sales", () => {
    const sales = [
      { currency: "ZMW", exchangeRate: "20.8", totalAmount: 96.15, nativeZmwTotal: "2000.00" },
      { currency: "ZMW", totalAmount: 100, nativeZmwTotal: "1999.92" },
      { totalAmount: 10 },
    ];
    expect(formatSalesDetailsTotal(sales, currency)).toBe("K4,218.92");
    expect(formatSalesDetailsTotal(sales, { ...currency, selectedCurrency: "USD" })).toBe("$206.15");
  });

  it("does not mix USD fallback values with posted Kwacha when the current rate is unavailable", () => {
    const noRate = { ...currency, convertToDisplay: () => Number.NaN };
    expect(
      formatSalesDetailsTotal(
        [{ currency: "ZMW", totalAmount: 100, nativeZmwTotal: "2000.00" }, { totalAmount: 10 }],
        noRate
      )
    ).toBe("—");
    expect(formatSalesDetailsAmount({ totalAmount: 10 }, noRate)).toBe("$10.00");
  });
});
