import { describe, expect, it } from "vitest";
import {
  breakEven,
  type BreakEvenPoint,
  breakEvenScenario,
  EMPTY_SIMULATION,
  type PriceChange,
  simulate,
  type SimulatorBaseline,
} from "./breakEven";
import {
  clockMinuteFor,
  countWorkdays,
  elapsedMinutes,
  formatMinute,
  namedPeriod,
  previousPeriod,
  comparisonPeriod,
} from "./calendar";
import { DEFAULT_INTELLIGENCE_CONFIG as config } from "./config";
import { classifyStock, type StockSignals } from "./deadStock";
import { intelligenceFlags, normalizeSwitches } from "./features";
import { type DemandLine, planProduction, rawMixFor, scheduleJobs } from "./planning";
import { cellKind } from "./report";

const point: BreakEvenPoint = { fixedCost: 1000, valuePerKg: 1.5, variablePerKg: 1, actualKg: 500, kgPerBale: 45 };

describe("break-even", () => {
  it("divides fixed cost by contribution and rounds bales up", () => {
    const result = breakEven(point);
    expect(result.breakEvenKg?.toNumber()).toBe(2000);
    expect(result.breakEvenBales?.toNumber()).toBe(45);
    expect(result.breakEvenValue?.toNumber()).toBe(3000);
    expect(result.remainingKg?.toNumber()).toBe(1500);
    expect(result.achievementPercent?.toNumber()).toBe(25);
  });

  it("says so when it cannot be reached, and stays unknown without a price", () => {
    expect(breakEven({ ...point, variablePerKg: 1.5 })).toMatchObject({ achievable: false, breakEvenKg: null });
    expect(breakEven({ ...point, valuePerKg: null })).toMatchObject({ achievable: null, breakEvenKg: null });
  });

  it("never asks for a negative remainder", () => {
    expect(breakEven({ ...point, actualKg: 9000 }).remainingKg?.toNumber()).toBe(0);
  });

  it("tries other costs and prices from the same point", () => {
    const result = breakEvenScenario(point, { fixedPercent: 20, valuePercent: 0, variablePercent: -10 });
    expect(result.breakEvenKg?.toNumber()).toBe(2000);
  });
});

describe("price simulator", () => {
  const row = { label: "A", category: "Shirts", grade: "A", destination: "Beira" };
  const baseline: SimulatorBaseline = {
    rows: [
      { ...row, item: "A1", bales: 10, kg: 500, price: 100 },
      { ...row, item: "B1", category: "Hats", bales: 5, kg: 250, price: null },
    ],
    materialCost: 300,
    laborCost: 100,
    expenseCost: 50,
    fixedCost: 120,
    variableOther: 30,
  };
  const change = (values: Partial<PriceChange>): PriceChange => ({
    scope: "all",
    key: "",
    percent: 0,
    amount: 0,
    quantityPercent: 0,
    ...values,
  });
  const run = (changes: PriceChange[], extra = {}) => simulate(baseline, { ...EMPTY_SIMULATION, changes, ...extra });

  it("equals the baseline when nothing changes, with unpriced bales counted and not valued", () => {
    const totals = run([]);
    expect(totals.value.toNumber()).toBe(1000);
    expect(totals.cost?.toNumber()).toBe(450);
    expect(totals.profit?.toNumber()).toBe(550);
    expect(totals.unpricedBales).toBe(5);
  });

  it("applies changes in order and only where they belong", () => {
    expect(run([change({ percent: 10 }), change({ amount: 5 })]).value.toNumber()).toBe(1150);
    expect(run([change({ amount: 5 }), change({ percent: 10 })]).value.toNumber()).toBe(1155);
    expect(run([change({ scope: "category", key: "Hats", percent: 50 })]).value.toNumber()).toBe(1000);
  });

  it("never takes a price below zero and moves variable cost with quantity", () => {
    expect(run([change({ amount: -500 })]).value.toNumber()).toBe(0);
    const doubled = run([change({ quantityPercent: 100 })]);
    expect(doubled.value.toNumber()).toBe(2000);
    expect(doubled.cost?.toNumber()).toBe(300 * 2 + 30 * 2 + 120);
  });

  it("moves every price with the exchange rate and leaves the baseline untouched", () => {
    const before = structuredClone(baseline);
    expect(run([], { fxPercent: -10 }).value.toNumber()).toBe(900);
    expect(baseline).toEqual(before);
  });
});

describe("factory calendar", () => {
  const schedule = { ...config.schedule, workdays: [1, 2, 3, 4, 5, 6], holidays: ["2026-03-04"], breakMinutes: 60 };

  it("names periods in calendar terms", () => {
    expect(namedPeriod("last_month", "2026-03-31")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(namedPeriod("last_week", "2026-03-01")).toEqual({ from: "2026-02-16", to: "2026-02-22" });
    expect(previousPeriod("2026-03-01", "2026-03-31")).toEqual({ from: "2026-01-29", to: "2026-02-28" });
  });

  it("compares like with like", () => {
    const compared = (from: string, to: string) => Object.values(comparisonPeriod(from, to, schedule)).join(" ");
    // A Monday is compared with the last working day, not with an empty Sunday.
    expect(compared("2026-03-09", "2026-03-09")).toBe("2026-03-07 2026-03-07");
    expect(compared("2026-03-09", "2026-03-11")).toBe("2026-03-02 2026-03-04");
    expect(compared("2026-03-01", "2026-03-10")).toBe("2026-02-01 2026-02-10");
    expect(compared("2026-02-01", "2026-02-28")).toBe("2026-01-01 2026-01-31");
    expect(compared("2026-01-01", "2026-03-10")).toBe("2025-01-01 2025-03-10");
    expect(compared("2026-03-05", "2026-03-15")).toBe("2026-02-22 2026-03-04");
  });

  it("skips rest days and holidays", () => {
    expect(countWorkdays("2026-03-02", "2026-03-08", schedule)).toBe(5);
  });

  it("spreads breaks over the 7:00 to 17:00 day", () => {
    expect(elapsedMinutes(schedule, 6 * 60)).toBe(0);
    expect(elapsedMinutes(schedule, 12 * 60)).toBe(270);
    expect(elapsedMinutes(schedule, 23 * 60)).toBe(540);
    expect(formatMinute(clockMinuteFor(schedule, 270) ?? 0)).toBe("12:00");
    expect(clockMinuteFor(schedule, 541)).toBeNull();
  });
});

describe("dead stock", () => {
  const item: StockSignals = {
    bales: 10,
    oldestDays: 5,
    historyDays: 400,
    daysWithoutDemand: 2,
    sold: 30,
    soldBefore: 30,
    produced: 10,
    monthlyDemand: 10,
    confirmed: false,
  };
  const of = (values: Partial<StockSignals>) => classifyStock({ ...item, ...values }, config.deadStock).classification;

  it("reads demand, coverage and history", () => {
    expect(of({ daysWithoutDemand: config.deadStock.noDemandDays, sold: 0, monthlyDemand: 0 })).toBe(
      "Potential Dead Stock"
    );
    expect(of({ historyDays: 1, sold: 0, daysWithoutDemand: null })).toBe("Insufficient Data");
    expect(of({ bales: 10 * config.deadStock.coverageMonths + 1 })).toBe("At Risk");
    expect(of({ confirmed: true })).toBe("Confirmed by Owner");
  });
});

describe("production planning", () => {
  const rules = { coverageDays: 30, safetyDays: 10, leadTimeDays: 0 };
  const line: DemandLine = {
    item: "A1",
    destinationId: 1,
    sold: 90,
    soldDays: 90,
    stock: 10,
    incoming: 5,
    requirements: 3,
  };

  it("adds forecast, safety and requirements, less stock and goods on the way", () => {
    const [plan] = planProduction([line], new Map(), rules);
    expect(plan).toMatchObject({ forecast: 30, safety: 10, targetStock: 40, allocated: 0, recommended: 28 });
  });

  it("gives a free factory bale to one destination only, the one that runs out first", () => {
    const plans = planProduction([line, { ...line, destinationId: 2, stock: 0 }], new Map([["A1", 40]]), rules);
    expect(plans.map((plan) => [plan.destinationId, plan.allocated, plan.recommended])).toEqual([
      [2, 38, 0],
      [1, 2, 26],
    ]);
  });

  it("recommends nothing where stock covers the forecast", () => {
    expect(planProduction([{ ...line, stock: 500 }], new Map(), rules)[0]?.recommended).toBe(0);
  });

  it("sizes the raw mix by the hardest category and shows the output nobody asked for", () => {
    const mix = rawMixFor(
      [
        { category: "Shirts", wantedKg: 100, share: 0.5 },
        { category: "Hats", wantedKg: 100, share: 0.25 },
        { category: "New", wantedKg: 10, share: 0 },
      ],
      0.8
    );
    expect(mix).toMatchObject({ finishedKg: 400, rawKg: 500, withoutHistory: ["New"] });
    expect(mix.outputs[0]).toMatchObject({ expectedKg: 200, extraKg: 100 });
  });

  it("fills working days up to capacity", () => {
    const job = { key: "a", label: "A", kg: 250, bales: 5 };
    const plan = scheduleJobs([job], "2026-03-07", 100, { ...config.schedule, workdays: [1, 2, 3, 4, 5, 6] }, 3);
    expect(plan.days.map((day) => [day.day, day.kg])).toEqual([
      ["2026-03-07", 100],
      ["2026-03-09", 100],
    ]);
    expect(plan.unscheduledKg).toBe(50);
  });
});

describe("switches and cells", () => {
  it("is OFF for anything that is not exactly true", () => {
    const switches = normalizeSwitches({ "live-profit": true, "stock-aging": "yes", unknown: true });
    expect(Object.entries(switches).filter(([, on]) => on)).toEqual([["live-profit", true]]);
    const flags = intelligenceFlags(switches, false);
    expect(flags.liveFactoryProfitEnabled).toBe(true);
    expect(flags.stockAgingEnabled).toBe(false);
  });

  it("shows a cell in its row's own unit", () => {
    const column = { id: "expected", label: "Expected", kind: "rate" as const, unitKey: "unit" };
    expect(cellKind(column, { unit: "KG" })).toBe("kg");
    expect(cellKind(column, { unit: "USD" })).toBe("money");
    expect(cellKind({ ...column, unitKey: undefined }, { unit: "KG" })).toBe("rate");
  });
});
