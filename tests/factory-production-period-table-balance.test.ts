// The report's Balance on Table fields and cost hiding are exercised over HTTP in
// tests/factory-production-value-table-balance-http.test.ts, the KPI card in
// tests/ui/production-report-balance-on-table-card.test.tsx.
import { describe, expect, it } from "vitest";
import { calculatePeriodTableBalance } from "../server/services/factory/bale-exports/production-value-math";

describe("selected-period Balance on Table", () => {
  it("derives 18,773 kg from two historical snapshots, never from today's ACTIVE batches", () => {
    // Example snapshot movement, NOT a hardcoded production result.
    const period = calculatePeriodTableBalance({
      weightAtEndKg: "92176.2",
      weightBeforePeriodKg: "73403.2",
      mixedPeriodWeightKg: "100000",
      mixedPeriodCost: "68000",
    });
    expect(period.weightKg).toBe(18773);
    expect(period.netChangeKg).toBe(18773);
    expect(period.direction).toBe("increase");
    expect(period.costPerKg).toBe(0.68);
    expect(period.value).toBe(12765.64);
  });

  it("reports a drawdown as a decrease instead of zero or extra inventory", () => {
    const period = calculatePeriodTableBalance({
      weightAtEndKg: "180",
      weightBeforePeriodKg: "300",
      mixedPeriodWeightKg: "300",
      mixedPeriodCost: "240",
    });
    expect(period.weightKg).toBe(120);
    expect(period.netChangeKg).toBe(-120);
    expect(period.direction).toBe("decrease");
    expect(period.costPerKg).toBe(0.8);
    expect(period.value).toBe(96);
  });

  it("shows zero movement when table weight is unchanged", () => {
    const period = calculatePeriodTableBalance({
      weightAtEndKg: "500",
      weightBeforePeriodKg: "500",
      mixedPeriodWeightKg: "0",
      mixedPeriodCost: "0",
    });
    expect(period).toEqual({
      weightKg: 0,
      netChangeKg: 0,
      direction: "unchanged",
      costPerKg: 0,
      value: 0,
    });
  });
});
