import { describe, expect, it } from "vitest";
import { retailStockCountHistoryContract } from "@shared/retailStockCountHistoryHeaders";

describe("Retail stock-count history header contract", () => {
  it("accepts only scalar fields displayed by the two read lists", () => {
    expect(
      retailStockCountHistoryContract.parse(
        JSON.stringify({
          filters: { status: { mode: "include", values: ["finalized"] } },
          conditions: { variance: { operator: "lte", value: "0" } },
          sort: { field: "finalized", direction: "desc" },
        })
      )
    ).not.toBeNull();
    expect(
      retailStockCountHistoryContract.parse(
        JSON.stringify({ filters: {}, sort: { field: "varianceValue", direction: "desc" } })
      )
    ).toBeNull();
  });
});
