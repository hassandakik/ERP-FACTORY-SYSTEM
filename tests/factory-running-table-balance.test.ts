import { describe, expect, it } from "vitest";
import { calculateRunningTableBalance } from "../server/services/factory/bale-exports/rollingTableBalanceMath";

describe("production-only running Balance on Table rate", () => {
  it("carries only the previous day's remaining value, not all past inputs", () => {
    const snapshot = calculateRunningTableBalance([
      { day: "2026-01-01", inKg: "200000", inValue: "120000", outKg: "100000" },
      { day: "2026-01-02", inKg: "100000", inValue: "55000", outKg: "0" },
    ]);
    expect(snapshot).toEqual({ weightKg: 200000, costPerKg: 0.575, value: 115000 });
  });

  it("takes same-day consumption at the new blended rate and resets after zero", () => {
    expect(
      calculateRunningTableBalance([
        { day: "2026-01-01", inKg: "100", inValue: "60", outKg: "100" },
        { day: "2026-01-02", inKg: "200", inValue: "105", outKg: "20" },
      ])
    ).toEqual({ weightKg: 180, costPerKg: 0.525, value: 94.5 });
    expect(
      calculateRunningTableBalance([
        { day: "2026-01-01", inKg: "100", inValue: "60", outKg: "0" },
        { day: "2026-01-02", inKg: "100", inValue: "55", outKg: "100" },
      ])
    ).toEqual({ weightKg: 100, costPerKg: 0.575, value: 57.5 });
  });

  it("does not fabricate a rate for zero stock or inconsistent movements", () => {
    expect(calculateRunningTableBalance([])).toEqual({ weightKg: 0, costPerKg: null, value: 0 });
    expect(calculateRunningTableBalance([{ day: "2026-01-01", inKg: "100", inValue: "60", outKg: "101" }])).toBeNull();
    expect(calculateRunningTableBalance([{ day: "2026-01-01", inKg: "0", inValue: "1", outKg: "0" }])).toBeNull();
  });
});
