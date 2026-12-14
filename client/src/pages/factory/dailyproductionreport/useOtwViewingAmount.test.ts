import { describe, expect, it } from "vitest";
import { createUsdReportProjection } from "@/lib/usdReportProjection";
import { formatOtwViewingAmount } from "./useOtwViewingAmount";

const state = { baseCurrency: "USD", displayCurrency: "ZMW", exchangeRate: 20.8 };

describe("OTW viewing amounts", () => {
  it("preserves the original USD format and translates only USD costs", () => {
    const usd = createUsdReportProjection({ ...state, selectedCurrency: "USD" });
    const kwacha = createUsdReportProjection({ ...state, selectedCurrency: "ZMW" });
    expect(formatOtwViewingAmount(usd, "USD", "$", 100)).toBe("$ 100.00");
    expect(formatOtwViewingAmount(kwacha, "USD", "$", 100)).toBe("K2,080.00");
    expect(formatOtwViewingAmount(kwacha, "EUR", "€", 100)).toBe("€ 100.00");
    expect(formatOtwViewingAmount(kwacha, "ZMW", "K", 2000)).toBe("K2,000.00");
    expect(formatOtwViewingAmount(usd, "CFA", "CFA", 60000)).toBe("CFA 60,000");
  });

  it("uses the Mali pair and keeps USD labelled when FX is unavailable", () => {
    const mali = createUsdReportProjection({
      baseCurrency: "CFA",
      displayCurrency: "USD",
      selectedCurrency: "CFA",
      exchangeRate: 600,
    });
    expect(formatOtwViewingAmount(mali, "USD", "$", 100)).toBe("CFA 60,000");
    const fallback = createUsdReportProjection({ ...state, selectedCurrency: "ZMW", exchangeRate: null });
    expect(formatOtwViewingAmount(fallback, "USD", "$", 100)).toBe("$ 100.00");
    expect(formatOtwViewingAmount(fallback, "USD", "$", 0)).toBe("—");
  });
});
