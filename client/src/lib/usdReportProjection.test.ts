import { describe, expect, it } from "vitest";
import {
  createUsdReportProjection,
  formatCompactProjectedUsd,
  formatProjectedUsd,
  formatProjectedUsdNumber,
  formatSignedProjectedUsd,
  projectUsdMoneyColumns,
} from "./usdReportProjection";
import type { CurrencyDisplayState } from "@/contexts/currencyDisplayFormatting";

const zmw: CurrencyDisplayState = {
  selectedCurrency: "ZMW",
  baseCurrency: "USD",
  displayCurrency: "ZMW",
  exchangeRate: 20,
};
const cfa: CurrencyDisplayState = {
  selectedCurrency: "CFA",
  baseCurrency: "CFA",
  displayCurrency: "USD",
  exchangeRate: 600,
};

describe("USD report projection", () => {
  it("translates numbers and keeps correct Zambia ngwee", () => {
    const projection = createUsdReportProjection(zmw);
    expect(projection.amount("12.345")).toBe(246.9);
    expect(formatProjectedUsd(projection, 12.345)).toBe("K246.90");
    expect(formatProjectedUsd(projection, 0.123456, 4)).toBe("K2.4691");
  });
  it("uses Mali whole CFA totals and preserves explicit unit-rate precision", () => {
    const projection = createUsdReportProjection(cfa);
    expect(formatProjectedUsd(projection, 12.345)).toBe("CFA 7,407");
    expect(formatProjectedUsd(projection, 0.000125, 4)).toBe("CFA 0.0750");
  });
  it("uses honest USD fallback for absent, invalid or negative FX", () => {
    for (const exchangeRate of [null, 0, -1, Infinity, NaN]) {
      const projection = createUsdReportProjection({ ...zmw, exchangeRate });
      expect(projection.currencyCode).toBe("USD");
      expect(projection.amount(25)).toBe(25);
      expect(formatProjectedUsd(projection, 25)).toBe("$25.00");
    }
    expect(createUsdReportProjection(cfa).amount("")).toBeNull();
  });
  it("preserves existing numeric USD presentation but labels translated or fallback money", () => {
    const usd = createUsdReportProjection({ ...zmw, selectedCurrency: "USD" });
    expect(formatProjectedUsdNumber(usd, 12345.6)).toBe("12,345.60");
    expect(formatProjectedUsdNumber(usd, 12345.6, 2, 2, false)).toBe("12345.60");
    expect(formatProjectedUsdNumber(createUsdReportProjection(zmw), 10)).toBe("K200.00");
    expect(formatProjectedUsdNumber(createUsdReportProjection({ ...zmw, exchangeRate: null }), 10)).toBe("$10.00");
    expect(formatProjectedUsdNumber(createUsdReportProjection(cfa), 10)).toBe("CFA 6,000");
    expect(formatProjectedUsdNumber(usd, null)).toBe("—");
  });

  it("keeps legacy compact USD totals without losing cents or native precision", () => {
    const usd = createUsdReportProjection({ ...zmw, selectedCurrency: "USD" });
    expect(formatCompactProjectedUsd(usd, 1875)).toBe("$1,875");
    expect(formatCompactProjectedUsd(usd, 54.5)).toBe("$54.50");
    expect(formatCompactProjectedUsd(usd, null)).toBe("—");
    expect(formatCompactProjectedUsd(usd, 0.75, 3, 10)).toBe("$0.750");
    expect(formatCompactProjectedUsd(createUsdReportProjection(zmw), 10)).toBe("K200.00");
    expect(formatCompactProjectedUsd(createUsdReportProjection(cfa), 10)).toBe("CFA 6,000");
  });

  it("retains the signs of financial differences across viewing currencies", () => {
    const usd = createUsdReportProjection({ ...zmw, selectedCurrency: "USD" });
    expect(formatSignedProjectedUsd(usd, 1250)).toBe("+$1,250.00");
    expect(formatSignedProjectedUsd(createUsdReportProjection(zmw), -10)).toBe("-K200.00");
    expect(formatSignedProjectedUsd(createUsdReportProjection(cfa), 10)).toBe("+CFA 6,000");
  });

  it("converts only explicitly USD money columns without touching quantity or native EUR", () => {
    const row = { qty: 4, total: 10, eur: 9 };
    const columns = projectUsdMoneyColumns<typeof row>(
      [
        { header: "Qty", type: "number", value: (r) => r.qty },
        { header: "Total (USD)", type: "money", value: (r) => r.total, numberFormatOptions: { currencyCode: "USD" } },
        { header: "EUR", type: "money", value: (r) => r.eur, numberFormatOptions: { currencyCode: "EUR" } },
      ],
      createUsdReportProjection(zmw)
    );
    expect(columns.map((c) => c.value(row))).toEqual([4, 200, 9]);
    expect(columns[1].header).toBe("Total (ZMW)");
    expect(columns[1].numberFormatOptions?.currencyCode).toBe("ZMW");
    expect(row.total).toBe(10);
  });
});
