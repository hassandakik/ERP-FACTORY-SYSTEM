import { describe, expect, it } from "vitest";
import { retailSalesHistoryHeaderContract } from "@shared/retailSalesHistoryHeaderFilters";

describe("Retail Sales History header contract", () => {
  it("accepts only the four scalar sale-card fields", () => {
    const parsed = retailSalesHistoryHeaderContract.parse(
      JSON.stringify({
        filters: { customer: { mode: "include", values: ["Walk-in"] } },
        conditions: { date: { operator: "between", value: "2026-01-01", end: "2026-01-31" } },
        sort: { field: "receipt", direction: "desc" },
      })
    );
    expect(parsed).toMatchObject({ sort: { field: "receipt", direction: "desc" } });
    expect(
      retailSalesHistoryHeaderContract.parse(
        JSON.stringify({ filters: {}, sort: { field: "total", direction: "asc" } })
      )
    ).toBeNull();
    expect(
      retailSalesHistoryHeaderContract.parse(
        JSON.stringify({ filters: {}, conditions: { status: { operator: "gte", value: "x" } } })
      )
    ).toBeNull();
  });
});
