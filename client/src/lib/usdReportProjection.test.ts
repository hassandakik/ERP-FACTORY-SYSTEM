import { describe, expect, it } from "vitest";
import { createUsdReportProjection, formatProjectedUsd, projectUsdMoneyColumns } from "./usdReportProjection";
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
