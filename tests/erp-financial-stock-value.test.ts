import { describe, it, expect } from "vitest";
import { financialErpStockValue } from "../shared/financialErpStockValue";
describe("ERP financial stock valuation", () => {
  it("recognizes provisional shortages without counting phantom zero-quantity assets", () => {
    const valuation = { total: "519723.84", excluded: { shortageValue: "-100.00", shortRowValue: "682.90" } };
    expect(financialErpStockValue(valuation)).toBe(519623.84);
  });
  it("uses exact cents and permits a net negative inventory obligation", () => {
    expect(financialErpStockValue({ total: "0.10", excluded: { shortageValue: "-0.21" } })).toBe(-0.11);
  });
});
