import { describe, expect, it } from "vitest";
import { classifyStock, type StockSignals } from "@shared/factoryIntelligence/deadStock";
import { planProduction, rawMixFor, scheduleJobs, type DemandLine } from "@shared/factoryIntelligence/planning";
import {
  breakEven,
  breakEvenScenario,
  EMPTY_SIMULATION,
  simulate,
  simulateRow,
  targetMargin,
  type SimulatorBaseline,
} from "@shared/factoryIntelligence/breakEven";

const text = (value: { toFixed: (places: number) => string } | null) => (value === null ? null : value.toFixed(2));

describe("dead stock classes", () => {
  const rules = {
    noDemandDays: 90,
    ageDays: 180,
    demandDays: 90,
    coverageMonths: 6,
    slowCoverageMonths: 3,
    fastCoverageMonths: 1,
    lowSellThroughPercent: 20,
    decliningPercent: 50,
    minimumHistoryDays: 30,
  };
  const normal: StockSignals = {
    bales: 20,
    oldestDays: 10,
    historyDays: 200,
    daysWithoutDemand: 5,
    sold: 30,
    soldBefore: 30,
    produced: 30,
    monthlyDemand: 10,
    confirmed: false,
  };
  it.each<[string, Partial<StockSignals>, string, string]>([
    ["two months of stock", {}, "Normal", "No action"],
    ["one month of stock", { bales: 10 }, "Fast Moving", "Keep producing"],
    ["demand above output", { bales: 10, produced: 29 }, "Fast Moving", "Review production: demand is above output"],
    ["four months of stock", { bales: 40 }, "Slow Moving", "Sell existing stock first"],
    ["overproduction", { bales: 40, produced: 31 }, "Slow Moving", "Reduce production and sell existing stock first"],
    ["seven months of stock", { bales: 70 }, "At Risk", "Sell existing stock first"],
    ["no demand rate", { monthlyDemand: 0 }, "At Risk", "Sell existing stock first"],
    [
      "falling sales of old stock",
      { sold: 10, produced: 10, oldestDays: 181 },
      "At Risk",
      "Review demand and destinations",
    ],
    ["falling sales alone", { sold: 10, produced: 10 }, "Normal", "No action"],
    [
      "no recent sale",
      { daysWithoutDemand: 90 },
      "Potential Dead Stock",
      "Stop production temporarily and sell existing stock first",
    ],
    [
      "never sold",
      { daysWithoutDemand: null, produced: 0 },
      "Potential Dead Stock",
      "Review the price or offer it to another destination",
    ],
    ["a new item", { historyDays: 10, sold: 0 }, "Insufficient Data", "Wait for more sales history"],
    ["no history", { historyDays: null }, "Insufficient Data", "Wait for more sales history"],
    [
      "the owner's word",
      { confirmed: true },
      "Confirmed by Owner",
      "Stop production temporarily and sell existing stock first",
    ],
  ])("%s", (_name, change, classification, action) => {
    expect(classifyStock({ ...normal, ...change }, rules)).toMatchObject({ classification, action });
  });
  it("gives every reason, and no sell-through without bales", () => {
    const bad = { bales: 100, oldestDays: 200, daysWithoutDemand: 95, sold: 2, soldBefore: 10, produced: 5 };
    expect(classifyStock({ ...normal, ...bad }, rules).reasons).toHaveLength(6);
    expect(classifyStock({ ...normal, bales: 0, sold: 0 }, rules).sellThroughPercent).toBeNull();
  });
});

describe("production plan", () => {
  const rules = { coverageDays: 30, safetyDays: 10, leadTimeDays: 20 };
  const line = (item: string, change: Partial<DemandLine> = {}): DemandLine => ({
    item,
    destinationId: 1,
    sold: 60,
    soldDays: 60,
    stock: 0,
    incoming: 0,
    requirements: 0,
    ...change,
  });
  const plan = (change: Partial<DemandLine>, free = 0) =>
    planProduction([line("A", change)], new Map([["A", free]]), rules)[0];
  it("ranks urgency by the days stock will last", () => {
    expect(plan({})).toMatchObject({ targetStock: 60, recommended: 60, priority: "High", confidence: "High" });
    expect(plan({ stock: 25 })).toMatchObject({ recommended: 35, priority: "Medium", daysOfStock: 25 });
    expect(plan({ stock: 35 })).toMatchObject({ recommended: 25, priority: "Low" });
    expect(plan({ stock: 35, requirements: 1 })).toMatchObject({ recommended: 26, priority: "High" });
    expect(plan({ stock: 60 })).toMatchObject({ recommended: 0, priority: "None" });
    expect(plan({ stock: 60 }).reason).toBe("Stock and goods in transit cover the forecast");
  });
  it("plans an open order for an item that never sold", () => {
    const row = plan({ sold: 0, soldDays: 0, requirements: 5, incoming: null }, 2);
    expect(row).toMatchObject({ daysOfStock: null, allocated: 2, recommended: 3, confidence: "Low", dailyDemand: 0 });
    expect(row.reason).toBe(
      "No recent sales; 5 bales on open orders; 2 bales can come from factory stock; goods in transit are not visible to you"
    );
  });
  it("lowers confidence for thin or negative records", () => {
    expect(plan({ soldDays: 29 }).confidence).toBe("Low");
    expect(plan({ stock: -1 }).confidence).toBe("Low");
    expect(plan({ soldDays: 45 }).confidence).toBe("Medium");
    expect(plan({ sold: 9 }).confidence).toBe("Medium");
  });
  it("gives shared free stock to the destination that runs out first", () => {
    const lines = [
      line("A", { destinationId: 3 }),
      line("A", { destinationId: 2 }),
      line("B", { sold: 0 }),
      line("C", { sold: 0 }),
    ];
    const result = planProduction(lines, new Map([["A", 70]]), rules);
    expect(result.map((r) => [r.item, r.destinationId, r.allocated])).toEqual([
      ["A", 2, 60],
      ["A", 3, 10],
      ["B", 1, 0],
      ["C", 1, 0],
    ]);
  });
  it("fills working days in order and reports what does not fit", () => {
    const schedule = {
      startMinute: 420,
      endMinute: 1020,
      breakMinutes: 0,
      workdays: [1, 2, 3, 4, 5],
      holidays: ["2026-06-08"],
      monthlyOperatingDays: 22,
    };
    const job = (key: string, kg: number) => ({ key, label: key, kg, bales: 1 });
    const jobs = [job("a", 150), job("none", 0), job("b", 100)];
    const full = scheduleJobs(jobs, "2026-06-05", 100, schedule);
    expect(full.days.map((d) => [d.day, d.jobs.map((j) => [j.job.key, j.kg])])).toEqual([
      ["2026-06-05", [["a", 100]]],
      [
        "2026-06-09",
        [
          ["a", 50],
          ["b", 50],
        ],
      ],
      ["2026-06-10", [["b", 50]]],
    ]);
    expect(full.unscheduledKg).toBe(0);
    expect(scheduleJobs(jobs, "2026-06-05", 100, schedule, 1)).toMatchObject({ unscheduledKg: 150 });
    expect(scheduleJobs(jobs, "2026-06-05", 0, schedule)).toEqual({ days: [], unscheduledKg: 250 });
  });
  it("sizes the raw mix by the hardest category", () => {
    const needs = [
      { category: "A", wantedKg: 50, share: 0.5 },
      { category: "B", wantedKg: 60, share: 0.2 },
      { category: "C", wantedKg: 5, share: 0 },
    ];
    const mix = rawMixFor(needs, 0.8);
    expect(mix).toMatchObject({ withoutHistory: ["C"] });
    expect(mix.finishedKg).toBeCloseTo(300);
    expect(mix.rawKg).toBeCloseTo(375);
    expect(mix.outputs[0].extraKg).toBeCloseTo(100);
    expect(rawMixFor(needs, null).rawKg).toBeNull();
    expect(rawMixFor([], 0).rawKg).toBeNull();
  });
});

describe("break-even and price simulator", () => {
  const point = { fixedCost: 100, valuePerKg: 3, variablePerKg: 1, actualKg: 25, kgPerBale: 45 };
  it("answers only what the known figures allow", () => {
    expect(text(breakEven(point).breakEvenKg)).toBe("50.00");
    expect(text(breakEven(point).breakEvenBales)).toBe("2.00");
    expect(text(breakEven(point).achievementPercent)).toBe("50.00");
    expect(breakEven({ ...point, kgPerBale: null }).breakEvenBales).toBeNull();
    expect(breakEven({ ...point, valuePerKg: null })).toMatchObject({ achievable: null, contributionPerKg: null });
    expect(breakEven({ ...point, variablePerKg: null }).achievable).toBeNull();
    expect(breakEven({ ...point, variablePerKg: 3 })).toMatchObject({ achievable: false, breakEvenKg: null });
    expect(text(breakEven({ ...point, fixedCost: 0 }).achievementPercent)).toBe("100.00");
  });
  it("moves known figures by a percentage and keeps unknown ones unknown", () => {
    const change = { fixedPercent: 10, valuePercent: 0, variablePercent: 100 };
    expect(text(breakEvenScenario(point, change).breakEvenKg)).toBe("110.00");
    expect(breakEvenScenario({ ...point, valuePerKg: null }, change).achievable).toBeNull();
  });
  const row = {
    item: "A",
    label: "A",
    category: "Shoes",
    grade: "1",
    destination: "X",
    bales: 10,
    kg: 450,
    price: 100,
  };
  const baseline: SimulatorBaseline = {
    rows: [row, { ...row, item: "B", price: null, bales: 5, kg: 225 }],
    materialCost: 300,
    laborCost: 100,
    expenseCost: 100,
    fixedCost: 150,
    variableOther: 50,
  };
  it("applies changes in order to matching rows and never below zero", () => {
    const change = (
      scope: "all" | "category",
      key: string,
      percent: number,
      amount: number,
      quantityPercent: number
    ) => ({
      scope,
      key,
      percent,
      amount,
      quantityPercent,
    });
    const changed = simulateRow(row, [
      change("all", "", 10, 0, 0),
      change("category", "Shoes", 0, 5, 50),
      change("category", "Hats", 99, 99, 99),
    ]);
    expect([text(changed.price), text(changed.bales), text(changed.value)]).toEqual(["115.00", "15.00", "1725.00"]);
    const floor = simulateRow(row, [change("all", "", 0, -500, -200)]);
    expect([text(floor.price), text(floor.bales)]).toEqual(["0.00", "0.00"]);
    expect(simulateRow({ ...row, price: null }, [change("all", "", 10, 0, 0)])).toMatchObject({
      price: null,
      value: null,
    });
  });
  it("totals the scenario and leaves profit open without a material cost", () => {
    const totals = simulate(baseline, { ...EMPTY_SIMULATION, fxPercent: 10 });
    expect([text(totals.value), text(totals.cost), text(totals.profit)]).toEqual(["1100.00", "500.00", "600.00"]);
    expect(totals.unpricedBales).toBe(5);
    const unknown = simulate({ ...baseline, materialCost: null }, EMPTY_SIMULATION);
    expect(unknown).toMatchObject({
      cost: null,
      profit: null,
      marginPercent: null,
      profitPerKg: null,
      breakEvenKg: null,
    });
    const nothing = simulate({ ...baseline, rows: [], laborCost: 0, expenseCost: 0 }, EMPTY_SIMULATION);
    expect(nothing).toMatchObject({ marginPercent: null, profitPerKg: null });
  });
  it("finds the value for a wanted margin", () => {
    const totals = simulate(baseline, EMPTY_SIMULATION);
    const target = targetMargin(totals, 50);
    expect([text(target?.value ?? null), text(target?.changePercent ?? null)]).toEqual(["1000.00", "0.00"]);
    expect(targetMargin(totals, 100)).toBeNull();
    expect(targetMargin({ ...totals, cost: null }, 10)).toBeNull();
    expect(targetMargin({ cost: totals.cost, value: totals.value.times(0) }, 10)?.changePercent).toBeNull();
  });
});
