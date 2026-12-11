import { describe, expect, it } from "vitest";
import { createUsdReportProjection } from "@/lib/usdReportProjection";
import { receiptDisplayEquivalent, receiptPayableView } from "./retailReceiptViewingAmounts";

const zambia = { baseCurrency: "USD", displayCurrency: "ZMW", exchangeRate: 20.8 };

describe("retail receipt viewing currency", () => {
  it("uses the exact original Kwacha instead of reconstructing it from rounded USD", () => {
    const receipt = { currency: "ZMW", purchaseTotal: "2000", baseTotal: "96.15" };
    const local = createUsdReportProjection({ ...zambia, selectedCurrency: "ZMW" });
    const usd = createUsdReportProjection({ ...zambia, selectedCurrency: "USD" });
    expect(receiptPayableView(receipt, local)).toEqual({ viewing: "K2,000.00", original: null });
    expect(receiptPayableView(receipt, usd)).toEqual({ viewing: "$96.15", original: "K2,000.00" });
    expect(receiptDisplayEquivalent(receipt, local)).toBeNull();
  });
  it("preserves the original USD receipt presentation and gives a separate local equivalent", () => {
    const receipt = { currency: "USD", purchaseTotal: "84.00", baseTotal: "84.00" };
    const usd = createUsdReportProjection({ ...zambia, selectedCurrency: "USD" });
    const local = createUsdReportProjection({ ...zambia, selectedCurrency: "ZMW" });
    expect(receiptPayableView(receipt, usd)).toEqual({ viewing: "$84", original: null });
    expect(receiptDisplayEquivalent(receipt, usd)).toBeNull();
    expect(receiptDisplayEquivalent(receipt, local)).toBe("K1,747.20");
  });
  it("preserves original CFA regardless of the current quote", () => {
    const receipt = { currency: "CFA", purchaseTotal: "40000", baseTotal: "66.12" };
    const local = createUsdReportProjection({
      baseCurrency: "CFA",
      displayCurrency: "USD",
      selectedCurrency: "CFA",
      exchangeRate: 600,
    });
    expect(receiptPayableView(receipt, local)).toEqual({ viewing: "CFA 40,000", original: null });
  });
});
