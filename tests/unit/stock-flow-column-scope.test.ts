import { describe, expect, it } from "vitest";
import { completeStockFlowRows } from "../../client/src/pages/stock-in-sales-report/stockFlowColumnScope";

describe("stock-flow filter dataset scope", () => {
  const complete = { rows: [{ id: 1 }], total: 1, page: 1, truncated: false };

  it("allows complete and empty first-page responses", () => {
    expect(completeStockFlowRows(complete)).toBe(true);
    expect(completeStockFlowRows({ ...complete, rows: [], total: 0 })).toBe(true);
  });

  it.each([
    undefined,
    { ...complete, truncated: true },
    { ...complete, truncated: undefined },
    { ...complete, page: 2 },
    { ...complete, total: 2 },
    { ...complete, total: -1 },
    { ...complete, total: 1.5 },
    { ...complete, rows: undefined },
    { ...complete, rows: null },
    { ...complete, rows: { length: 1 } },
    { ...complete, rows: "x" },
  ])("does not enable filtering for incomplete or malformed data: %j", (payload) => {
    expect(completeStockFlowRows(payload as typeof complete | undefined)).toBe(false);
  });
});
