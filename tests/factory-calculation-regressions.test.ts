import { describe, it, expect } from "vitest";
import { toMoney } from "../server/lib/money";
import { computeWorkerPayAmounts } from "../server/routes/payroll/core/workerPayAmounts";
import { estimateMix } from "../server/services/factory-intelligence/mixEstimate";
import { calculatePeriodTableBalance } from "../server/services/factory/bale-exports/production-value-math";

function transport(start: string, end: string, monthly: string) {
  return computeWorkerPayAmounts({
    worker: { baseSalary: "1200", transportAllowance: monthly },
    days: 15,
    periodStart: start,
    periodEnd: end,
    attendance: [],
    bonus: toMoney(0),
    advanceBalance: toMoney(0),
    advanceOverride: null,
    transportOverride: null,
    pendingDeductions: toMoney(0),
  }).transport;
}

describe("factory calculation boundaries", () => {
  it.each(["60", "60.01"])("keeps partial payroll transport at the monthly entitlement %s", (amount) => {
    const first = transport("2026-11-01", "2026-11-15", amount);
    const second = transport("2026-11-16", "2026-11-30", amount);
    expect(first.plus(second).toFixed(2)).toBe(toMoney(amount).toFixed(2));
  });
  it("prices an opening-stock drawdown when there were no new mixes", () => {
    expect(
      calculatePeriodTableBalance({
        weightBeforePeriodKg: 300,
        weightAtEndKg: 180,
        mixedPeriodWeightKg: 0,
        mixedPeriodCost: 0,
        openingRate: "0.80",
      })
    ).toMatchObject({ value: 96, direction: "decrease", netChangeKg: -120 });
  });
  const sources = [
    { supplierId: 1, containerId: null, kg: "600", cost: "1" },
    { supplierId: 2, containerId: null, kg: "400", cost: "2" },
  ];
  it("weights source costs and uses the actual product size, measured waste and zero margin", () => {
    const plan = estimateMix(sources, 20, 0, 0, "30");
    expect(plan).toMatchObject({ expectedCostPerBale: 28, expectedProfit: 0, historicalWastePct: 3 });
    expect(plan?.sources.map((s) => s.kgPerBale)).toEqual([12, 8]);
  });
  it("distinguishes missing waste and rejects impossible margins and sizes", () => {
    expect(estimateMix(sources, 20, 0, 20, null)).toMatchObject({ expectedProfit: 7, historicalWastePct: null });
    expect(estimateMix(sources, 20, 0, 100, null)).toBeNull();
    expect(estimateMix(sources, 0, 0, 20, null)).toBeNull();
  });
});
