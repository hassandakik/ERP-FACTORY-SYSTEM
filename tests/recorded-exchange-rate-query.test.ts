import { describe, expect, it, vi } from "vitest";
import {
  recordedExchangeRateFilter,
  recordedExchangeRateOrder,
} from "../server/services/accounting/recordedExchangeRateQuery";

vi.mock("@shared/schema", () => ({
  exchangeRates: { companyId: "company", fromCurrency: "from", toCurrency: "to", effectiveDate: "effective" },
}));
vi.mock("drizzle-orm", () => ({
  and: (...conditions: unknown[]) => conditions,
  eq: (column: string, value: unknown) => ({ column, value }),
  sql: (parts: TemplateStringsArray, ...values: unknown[]) => ({ parts: [...parts], values }),
}));

describe("recorded exchange rate query", () => {
  it("requires the exact company and currency pair with an inclusive effective-date cutoff", () => {
    expect(
      recordedExchangeRateFilter({ companyId: 12, fromCurrency: "USD", toCurrency: "EUR", asOf: "2026-11-20" })
    ).toEqual([
      { column: "company", value: 12 },
      { column: "from", value: "USD" },
      { column: "to", value: "EUR" },
      { parts: ["", " <= ", ""], values: ["effective", "2026-11-20"] },
    ]);
    expect(recordedExchangeRateOrder()).toEqual({ parts: ["", " DESC"], values: ["effective"] });
  });
});
