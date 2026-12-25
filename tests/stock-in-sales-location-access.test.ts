import { describe, expect, it } from "vitest";

import { outsideAssignedScope } from "../server/routes/stats/stockInSalesFilters";
import {
  StockInSalesLocationAccessError,
  applyRequestedLocationScope,
} from "../server/services/reports/stockInSalesLocationAccess";

describe("stock in and sales report location scope", () => {
  it("uses every assigned location when no explicit location filter is supplied", () => {
    expect(applyRequestedLocationScope([], [12, 13, 12])).toEqual([12, 13]);
  });

  it("keeps an explicitly requested subset of assigned locations", () => {
    expect(applyRequestedLocationScope([13], [12, 13])).toEqual([13]);
  });

  it("rejects any requested location outside the user's assignments", () => {
    expect(() => applyRequestedLocationScope([12, 99], [12, 13])).toThrow(
      "You can only view report data for your assigned locations"
    );
  });

  it("rejects restricted users without an assigned report location", () => {
    expect(() => applyRequestedLocationScope([], [])).toThrow(StockInSalesLocationAccessError);
  });

  it("accepts only a list holding exactly the assigned location", () => {
    expect(outsideAssignedScope(12, [12])).toBe(false);
    expect(outsideAssignedScope(null, [1, 2])).toBe(false);
    expect(outsideAssignedScope(12, [])).toBe(true);
    expect(outsideAssignedScope(12, [12, 13])).toBe(true);
    // A repeated or malformed query value can reach a filter as a string.
    expect(outsideAssignedScope(1, JSON.parse('"1"'))).toBe(true);
    expect(outsideAssignedScope(12, JSON.parse('{"0":12,"length":1}'))).toBe(true);
  });
});
