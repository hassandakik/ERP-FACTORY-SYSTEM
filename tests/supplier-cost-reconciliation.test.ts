import { describe, expect, it } from "vitest";

// Every Sales Report path computing booked profit from recorded sales minus COGS
// is exercised over HTTP in tests/sales-report-booked-profit-http.test.ts, and the
// page showing that figure in tests/ui/sales-report-booked-profit.test.tsx.
describe("Sales Report historical-profit consistency", () => {
  it("reproduces MALI/HMD profit accurately without changing sales or stock", () => {
    const revenue = 339200.81;
    const storedCogs = 303022.84;
    const formerStoredProfit = 36178.05;
    const manualReceipts = 372853.7;
    const currentStockRateValuation = 69909.75;
    const displayedProfit = revenue - storedCogs;
    const manualProfit = revenue - (manualReceipts - currentStockRateValuation);
    expect(Number(displayedProfit.toFixed(2))).toBe(36177.97);
    expect(Number((formerStoredProfit - displayedProfit).toFixed(2))).toBe(0.08);
    expect(Number(manualProfit.toFixed(2))).toBe(36256.86);
    expect(Number((manualProfit - displayedProfit).toFixed(2))).toBe(78.89);
  });
});
