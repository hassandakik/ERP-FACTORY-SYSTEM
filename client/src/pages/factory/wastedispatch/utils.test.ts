import { formatFixed } from "@/lib/format";
import { afterEach, describe, expect, it } from "vitest";

import { resetFormatSettings, setFormatSettings } from "@/lib/format/formatSettings";

import { formatUsdTrimmed } from "@/lib/moneyDisplay";
import { buildDispatchPrintHtml } from "./optimizedPrint";
import { createUsdReportProjection } from "@/lib/usdReportProjection";
import { formatWasteDispatchViewingAmount } from "./useWasteDispatchMoney";

afterEach(() => resetFormatSettings());

describe("waste dispatch formatters", () => {
  it("keeps the English USD output of the old Intl code", () => {
    expect(formatUsdTrimmed(0)).toBe("$0");
    expect(formatUsdTrimmed(1234)).toBe("$1,234");
    expect(formatUsdTrimmed(1234.5)).toBe("$1,234.50");
    expect(formatUsdTrimmed(0.005)).toBe("$0.01");
    expect(formatUsdTrimmed(-12.3)).toBe("$-12.30");
    expect(formatFixed(1500, 1)).toBe("1,500.0");
  });

  it("follows the user's language for separators", () => {
    setFormatSettings({ language: "fr" });
    expect(formatUsdTrimmed(1234.5)).toBe("$1 234,50");
    expect(formatFixed(1500, 1)).toBe("1 500,0");
  });
});

describe("Waste dispatch viewing currency print", () => {
  it("keeps USD cents and falls back to labelled USD without a valid quote", () => {
    const projection = createUsdReportProjection({
      selectedCurrency: "ZMW",
      baseCurrency: "USD",
      displayCurrency: "ZMW",
      exchangeRate: null,
    });
    expect(formatWasteDispatchViewingAmount(projection, 54.5)).toBe("$54.50");
    expect(formatWasteDispatchViewingAmount(projection, 54)).toBe("$54");
  });

  it.each([
    { selectedCurrency: "ZMW", baseCurrency: "USD", displayCurrency: "ZMW", exchangeRate: 20.8, expected: "K208.00" },
    { selectedCurrency: "CFA", baseCurrency: "CFA", displayCurrency: "USD", exchangeRate: 600, expected: "CFA 6,000" },
  ])("renders the selected currency in rows and totals, without converting quantities", (state) => {
    const projection = createUsdReportProjection(state);
    const html = buildDispatchPrintHtml(
      { dispatchNumber: "WD-1", dispatchDate: "2026-12-11" },
      [{ id: 1, referenceNumber: "B-1", productName: "Test", weightKg: 25, totalCost: 10 }],
      (amount) => formatWasteDispatchViewingAmount(projection, amount)
    );
    expect(html.split(state.expected)).toHaveLength(3);
    expect(html).toContain("25.0");
    expect(html).toContain("1 bale(s)");
  });
});
