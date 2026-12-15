import { describe, expect, it } from "vitest";
import { resolveContainerImportTotals } from "./containerImportAmounts";

describe("Factory container import display totals", () => {
  it("uses posted native and booked USD evidence instead of today's rate", () => {
    expect(
      resolveContainerImportTotals({ currencyCode: "ZMW", finalPayableAmount: "2000", finalPayableAmountUsd: "96.15" })
    ).toEqual({ currencyCode: "ZMW", native: 2000, bookedUsd: 96.15 });
    expect(
      resolveContainerImportTotals({ currencyCode: "CFA", finalPayableAmount: "0", finalPayableAmountUsd: "0" })
    ).toEqual({ currencyCode: "CFA", native: 0, bookedUsd: 0 });
  });

  it("does not fabricate USD totals for missing FX or aggregate mixed currencies", () => {
    expect(resolveContainerImportTotals({ currencyCode: "ZMW", finalPayableAmount: "2000" }).bookedUsd).toBeNull();
    expect(
      resolveContainerImportTotals({
        currencyCode: "CFA",
        totalKg: "100",
        ratePerKg: "600",
        freight: "10",
        freightCurrencyCode: "USD",
        fxRateToUsd: "0.0016666667",
        fxRateConfirmed: true,
      })
    ).toEqual({ currencyCode: "CFA", native: null, bookedUsd: null });
    expect(
      resolveContainerImportTotals({ currencyCode: "ZMW", finalPayableAmount: "2000", fxRateToUsd: "0.05" }).bookedUsd
    ).toBeNull();
    expect(
      resolveContainerImportTotals({
        currencyCode: "ZMW",
        finalPayableAmount: "2000",
        fxRateToUsd: "0.05",
        fxRateConfirmed: true,
      }).bookedUsd
    ).toBe(100);
  });
});
