import { describe, expect, it } from "vitest";
import {
  formatRentalViewingAmount,
  rentalDisplayFactor,
  type RentalDisplayState,
} from "./rentalDisplayCurrency";

const view = (displayCurrency: string, selectedCurrency: string, exchangeRate: number | null): RentalDisplayState => ({
  baseCurrency: "USD",
  displayCurrency,
  selectedCurrency,
  exchangeRate,
  hasExchangeRate: exchangeRate !== null,
});

describe("rental viewing currency", () => {
  it("switches USD and exact native Kwacha in both directions", () => {
    expect(formatRentalViewingAmount("2000.00", "ZMW", view("ZMW", "ZMW", 20))).toBe("K2,000.00");
    expect(formatRentalViewingAmount("2000.00", "ZMW", view("ZMW", "USD", 20))).toBe("$100");
    expect(formatRentalViewingAmount(100, "USD", view("ZMW", "ZMW", 20))).toBe("K2,000.00");
  });

  it("switches USD and CFA without using the Kwacha rate", () => {
    expect(formatRentalViewingAmount(100, "USD", view("CFA", "CFA", 600))).toBe("CFA 60,000");
    expect(formatRentalViewingAmount("60000", "CFA", view("CFA", "USD", 600))).toBe("$100");
    expect(formatRentalViewingAmount("40000", "CFA", view("CFA", "CFA", 605))).toBe("CFA 40,000");
    expect(rentalDisplayFactor("ZMW", view("CFA", "USD", 600))).toBeNull();
  });

  it("does not invent an exchange rate or missing original denomination", () => {
    expect(formatRentalViewingAmount(100, "USD", view("CFA", "CFA", null))).toBe("$100");
    expect(formatRentalViewingAmount(100, null, view("CFA", "CFA", 600))).toBe("Unverified currency");
    expect(rentalDisplayFactor("USD", view("CFA", "CFA", 0))).toBeNull();
  });
});
