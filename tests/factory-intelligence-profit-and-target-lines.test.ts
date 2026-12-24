import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { DEFAULT_INTELLIGENCE_CONFIG, type IntelligenceConfig } from "../shared/factoryIntelligence/config";
import {
  allocateRow,
  computeTotals,
  laborCost,
  materialCost,
  type ProfitInput,
  type ProfitModel,
} from "../server/services/factory-intelligence/profitModel";
import {
  EMPTY_FACT,
  type ProductionFact,
  type ProductionFacts,
} from "../server/services/factory-intelligence/productionFacts";
import type { ReportContext } from "../server/services/factory-intelligence/reportContext";
import { lineRow, mixLines, valuePerKg } from "../server/services/factory-intelligence/targetLines";
import {
  storedTarget,
  targetStatus,
  type FactoryTarget,
  type StoredTarget,
} from "../server/services/factory-intelligence/targetPlan";

const d = (value: number | string) => new Decimal(value);
const fact = (over: Partial<ProductionFact> = {}): ProductionFact => ({
  ...EMPTY_FACT,
  key: "Men",
  label: "Men",
  bales: 10,
  kg: d(400),
  value: d(1000),
  baleCost: d(500),
  ...over,
});
const part = (
  kind: ProfitInput["parts"][number]["kind"],
  fixed: number,
  variable: number
): ProfitInput["parts"][number] => ({
  kind,
  amount: d(fixed + variable),
  fixed: d(fixed),
  variable: d(variable),
  source: "recorded",
});
const config = (over: Partial<IntelligenceConfig> = {}): IntelligenceConfig => ({
  ...DEFAULT_INTELLIGENCE_CONFIG,
  ...over,
});
const text = (value: Decimal | null | undefined) => (value == null ? null : value.toString());

describe("estimated profit of a period", () => {
  const input = (over: Partial<ProfitInput> = {}): ProfitInput => ({
    total: fact(),
    material: { ratePerKg: d("1.5"), wasteKg: d(20) },
    labor: { direct: d(60), indirect: d(10), source: "recorded" },
    parts: [part("electricity", 5, 15), part("indirect", 40, 0)],
    config: config(),
    ...over,
  });

  it("separates direct, indirect, fixed and variable cost", () => {
    const totals = computeTotals(input());
    expect({
      material: text(totals.materialCost),
      waste: text(totals.wasteCost),
      direct: text(totals.directCost),
      indirect: text(totals.indirectCost),
      total: text(totals.totalCost),
      gross: text(totals.grossProfit),
      operating: text(totals.operatingProfit),
      margin: text(totals.marginPercent),
      fixed: text(totals.fixedCost),
      variable: text(totals.variableCost),
    }).toEqual({
      material: "600",
      waste: "30",
      direct: "710",
      indirect: "50",
      total: "760",
      gross: "290",
      operating: "240",
      margin: "24",
      fixed: "115",
      variable: "645",
    });
  });

  it("counts variable labor by volume and leaves waste out when asked", () => {
    const totals = computeTotals(
      input({
        config: config({
          labor: { ...DEFAULT_INTELLIGENCE_CONFIG.labor, behaviour: "variable" },
          rawCost: { basis: "bale_cost", includeWaste: false },
        }),
      })
    );
    expect([totals.materialCost, totals.wasteCost, totals.fixedCost, totals.variableCost].map(text)).toEqual([
      "500",
      "0",
      "45",
      "585",
    ]);
  });

  it("keeps cost and profit unknown without a material rate, and values an empty period at zero", () => {
    const unknown = computeTotals(input({ material: { ratePerKg: null, wasteKg: d(5) } }));
    expect([unknown.directCost, unknown.totalCost, unknown.operatingProfit, unknown.variableCost]).toEqual([
      null,
      null,
      null,
      null,
    ]);
    const empty = computeTotals(input({ total: fact({ bales: 0, kg: d(0), value: null }) }));
    expect([text(empty.value), text(empty.materialCost)]).toEqual(["0", "0"]);
    const missing = computeTotals(input({ labor: { direct: null, indirect: null, source: "missing" } }));
    expect(text(missing.directCost)).toBe("650");
    expect(text(materialCost(input()))).toBe("600");
  });

  const context = (labor: Partial<IntelligenceConfig["labor"]>) =>
    reportContext({ config: config({ labor: { ...DEFAULT_INTELLIGENCE_CONFIG.labor, ...labor } }) });
  it("takes labor from a rate, from attendance or from payroll and says when there is none", () => {
    const facts: Parameters<typeof laborCost>[1] = JSON.parse(JSON.stringify({ total: [{}], source: "accrual" }));
    if (facts) Object.assign(facts.total[0], { direct: d(3), indirect: d(4) });
    const read = (labor: Partial<IntelligenceConfig["labor"]>, from: typeof facts) => {
      const cost = laborCost(context(labor), from, d(400));
      return [cost.source, text(cost.direct), text(cost.indirect)];
    };
    expect(read({ source: "per_kg", perKg: 0.1 }, null)).toEqual(["estimated", "40", "0"]);
    expect(read({ source: "per_kg", perKg: null }, null)).toEqual(["missing", null, null]);
    expect(read({ source: "accrual" }, facts)).toEqual(["estimated", "3", "4"]);
    expect(read({ source: "payroll" }, facts)).toEqual(["recorded", "3", "4"]);
    expect(read({ source: "payroll" }, null)).toEqual(["missing", null, null]);
  });

  it("gives one row its own material and a KG share of everything else", () => {
    const totals = computeTotals(input());
    const model: Partial<ProfitModel> = { totals };
    const material: Partial<ProfitModel["material"]> = { ratePerKg: d("1.5") };
    Object.assign(model, { material });
    const row = (over: Partial<ProductionFact>, labor?: Decimal) =>
      allocateRow(model as ProfitModel, reportContext(), fact({ kg: d(100), value: d(300), ...over }), labor);
    const quarter = row({});
    expect([quarter.cost, quarter.profit, quarter.margin, quarter.profitPerKg].map(text)).toEqual(
      ["190", "110", "36.666666666666666667", "1.1"].map((v) => expect.stringContaining(v.slice(0, 8)))
    );
    expect(text(row({}, d(0)).cost)).toBe("172.5");
    expect(text(row({ bales: 0, value: null }).value)).toBe("0");
  });
});

/** A one-day report on Thursday 1 October 2026 at noon, halfway through a 7:00-17:00 day. */
function reportContext(over: Partial<ReportContext> = {}): ReportContext {
  const context: Partial<ReportContext> = {
    companyId: 1,
    from: "2026-10-01",
    to: "2026-10-01",
    today: "2026-10-01",
    minuteNow: 720,
    config: config(),
    selling: true,
    warnings: new Map(),
    ...over,
  };
  return context as ReportContext;
}

const stored = (over: Partial<StoredTarget>): StoredTarget => {
  const row: Partial<StoredTarget> = {
    dimension: "category",
    dimensionKey: "Men",
    period: "day",
    targetKg: "800",
    targetBales: null,
    effectiveFrom: "2026-01-01",
    effectiveTo: null,
    ...over,
  };
  return row as StoredTarget;
};

describe("expected against actual production", () => {
  const { targets } = DEFAULT_INTELLIGENCE_CONFIG;
  it.each([
    [null, "No target"],
    [100, "On target"],
    [85, "Near target"],
    [84.9, "Below target"],
  ])("calls %s percent %s", (percent, status) => {
    expect(targetStatus(percent === null ? null : d(percent), targets)).toBe(status);
  });

  const facts = (category: ProductionFact[]): ProductionFacts => {
    const total = category.reduce((sum, row) => sum.plus(row.kg), d(0));
    const value: Partial<ProductionFacts> = { category, total: [fact({ key: "", kg: total })] };
    return value as ProductionFacts;
  };

  it("uses a stored target first and otherwise shares the factory target by the recent mix", () => {
    const history = facts([
      fact({ kg: d(3000), bales: 75, category: "Clothes" }),
      fact({ key: "Shoes", label: "Shoes", kg: d(1000), bales: 20, value: null }),
    ]);
    const now = facts([
      fact({ kg: d(200), bales: 5 }),
      fact({ key: "New", label: "", kg: d(10), bales: 0, value: null }),
    ]);
    const target: FactoryTarget = {
      kg: { full: d(1000), due: d(500) },
      byDay: new Map(),
      hours: {},
      source: "analytical",
    };
    const lines = mixLines(reportContext(), "category", { facts: now, history }, target, [
      stored({}),
      stored({ dimensionKey: "Own", targetKg: null, targetBales: "8" }),
    ]);
    const shown = Object.fromEntries(
      lines.map((line) => [
        line.key,
        [line.label, line.source, text(line.kg.full), text(line.kg.due), text(line.bales.full)],
      ])
    );
    expect(shown).toEqual({
      Men: ["Men", "Analytical target", "800", "400", null],
      Shoes: ["Shoes", "Estimated from recent mix", "250", "125", "5"],
      New: ["New", "Estimated from recent mix", "0", "0", null],
      Own: ["Own", "Analytical target", null, null, "8"],
    });
    expect(lines[0].key).toBe("Men");
    const noTarget: FactoryTarget = { ...target, kg: { full: null, due: null } };
    expect(mixLines(reportContext(), "category", { facts: now, history }, noTarget, [])[0].source).toBe("None");
  });

  it("writes one row with its variance and hides values from people who may not see them", () => {
    const line = {
      key: "Men",
      label: "Men",
      kg: { full: d(800), due: d(400) },
      bales: { full: null, due: null },
      made: fact({ kg: d(360), bales: 9, value: d(900) }),
      valuePerKg: d("2.5"),
      source: "Analytical target",
    };
    const row = lineRow(reportContext(), line);
    expect(row).toMatchObject({ category: null, actual_bales: 9, status: "Near target" });
    expect(Number(row.diff_kg)).toBe(-40);
    expect(Number(row.diff_value)).toBe(-100);
    expect(lineRow(reportContext({ selling: false }), line)).not.toHaveProperty("actual_value");
    const byBales = {
      ...line,
      kg: { full: null, due: null },
      bales: { full: d(9), due: d(9) },
      made: fact({ bales: 0, value: null, kg: d(0) }),
    };
    expect(lineRow(reportContext(), byBales)).toMatchObject({ status: "Below target" });
    expect(text(valuePerKg(fact({ unpricedKg: d(200) })))).toBe("5");
  });

  it.each([
    ["hour", "100", "1000"],
    ["day", "100", "100"],
    ["week", "600", "100"],
    ["month", "2600", "100"],
  ])("spreads a target per %s over the working days", (period, targetKg, daily) => {
    const { kg } = storedTarget(reportContext(), [stored({ period, targetKg })], "category", "Men");
    expect([text(kg.full), text(kg.due)]).toEqual([daily, d(daily).div(2).toString()]);
  });

  it("skips Sundays and days outside the target, and expects nothing yet of tomorrow", () => {
    const context = reportContext({ from: "2026-09-30", to: "2026-10-04" });
    const rows = [stored({ effectiveFrom: "2026-10-01", effectiveTo: "2026-10-02" })];
    const { kg } = storedTarget(context, rows, "category", "Men");
    expect([text(kg.full), text(kg.due)]).toEqual(["1600", "400"]);
  });
});
