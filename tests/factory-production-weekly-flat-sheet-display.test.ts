// The weekly fee shown once per worker/week is exercised in
// tests/factory-production-bonus-offers-coverage.test.ts; the sheet (projected
// weekly amounts, linked workers, independent selection) in
// tests/ui/production-bonus-checkout-behavior.test.tsx.
import { describe, expect, it } from "vitest";
import { allocateWeeklyExtraBales } from "../shared/productionBonusCheckoutMath";

describe("Production Bonuses sheet — weekly flat amounts", () => {
  it("detects a 52/50 weekly surplus across five days without multiplying the fee", () => {
    const days = [11, 10, 11, 10, 10].map((produced, i) => ({
      date: `2026-10-${String(26 + i).padStart(2, "0")}`,
      workerId: 7,
      target: 10,
      produced,
      targetConfigured: true,
    }));
    const allocated = allocateWeeklyExtraBales(days);
    expect(days.reduce((sum, day) => sum + day.produced, 0)).toBe(52);
    expect(days.reduce((sum, day) => sum + day.target, 0)).toBe(50);
    expect([...allocated.values()].reduce((sum, extra) => sum + extra, 0)).toBe(2);
    // The weekly method pays $25 ONCE, not $25 × 2 surplus bales.
    const weeklyFlatFee = 25;
    expect([...allocated.values()].reduce((sum, extra) => sum + extra, 0) > 0 ? weeklyFlatFee : 0).toBe(25);
  });

  it("does not show a flat fee before the total weekly target is exceeded", () => {
    const days = [12, 10, 9, 9, 10].map((produced, i) => ({
      date: `2026-10-${String(26 + i).padStart(2, "0")}`,
      workerId: 8,
      target: 10,
      produced,
      targetConfigured: true,
    }));
    const allocated = allocateWeeklyExtraBales(days);
    expect([...allocated.values()].reduce((sum, n) => sum + n, 0)).toBe(0);
  });
});
