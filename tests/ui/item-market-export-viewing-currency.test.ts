import { describe, expect, it } from "vitest";
import { createUsdReportProjection } from "@/lib/usdReportProjection";
import { projectItemMarketMoney } from "@/pages/item-market-analysis/createItemMarketAnalysisWorkbook";

describe("item market export viewing currency", () => {
  it.each([
    ["ZMW", "USD", "ZMW", 20.8, 208],
    ["CFA", "CFA", "USD", 600, 6000],
  ] as const)(
    "projects only USD measures into %s",
    (selectedCurrency, baseCurrency, displayCurrency, exchangeRate, expected) => {
      const projection = createUsdReportProjection({ selectedCurrency, baseCurrency, displayCurrency, exchangeRate });
      const original = { currencies: "EUR", purchaseValue: 20, revenue: 10, profit: -10, marginPct: -100, soldQty: 2 };
      expect(projectItemMarketMoney(original, projection)).toEqual({
        ...original,
        revenue: expected,
        profit: -expected,
      });
      expect(original.revenue).toBe(10);
    }
  );
});
