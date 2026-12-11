import { afterEach, describe, expect, it } from "vitest";

import { resetFormatSettings, setFormatSettings } from "@/lib/format/formatSettings";

import { fmt, fmtKg } from "./utils";
import { buildDispatchPrintHtml } from "./optimizedPrint";
import { createUsdReportProjection, formatProjectedUsd } from "@/lib/usdReportProjection";

afterEach(() => resetFormatSettings());

describe("waste dispatch formatters", () => {
  it("keeps the English USD output of the old Intl code", () => {
    expect(fmt(0)).toBe("$0");
    expect(fmt(1234)).toBe("$1,234");
    expect(fmt(1234.5)).toBe("$1,234.50");
    expect(fmt(0.005)).toBe("$0.01");
    expect(fmt(-12.3)).toBe("$-12.30");
    expect(fmtKg(1500)).toBe("1,500.0");
  });

  it("follows the user's language for separators", () => {
    setFormatSettings({ language: "fr" });
    expect(fmt(1234.5)).toBe("$1 234,50");
    expect(fmtKg(1500)).toBe("1 500,0");
  });
});


describe("Waste dispatch viewing currency print", () => {
  it.each([
    { selectedCurrency: "ZMW", baseCurrency: "USD", displayCurrency: "ZMW", exchangeRate: 20.8, expected: "K208.00" },
    { selectedCurrency: "CFA", baseCurrency: "CFA", displayCurrency: "USD", exchangeRate: 600, expected: "CFA 6,000" },
  ])("renders the selected currency in rows and totals, without converting quantities", (state) => {
    const projection = createUsdReportProjection(state);
    const html = buildDispatchPrintHtml(
      { dispatchNumber: "WD-1", dispatchDate: "2026-12-11" },
      [{ id: 1, referenceNumber: "B-1", productName: "Test", weightKg: 25, totalCost: 10 }],
      (amount) => formatProjectedUsd(projection, amount, 0, 2)
    );
    expect(html.split(state.expected)).toHaveLength(3);
    expect(html).toContain("25.0");
    expect(html).toContain("1 bale(s)");
  });
});
