import { describe, expect, it } from "vitest";
import {
  allocateSourcesWithMinimumSplits,
  allocateWithSharedCaps,
  automaticMinimumItemQty,
  buildMixTargets,
  parseQuantity,
  removeTinyItems,
  type BusinessItem,
} from "../server/services/smart-target-mix/smartTransferBusinessRulesAllocateWithSharedCaps";
import { allocateTarget, type TargetItem } from "../server/services/smart-target-mix/smartTransferTargetMixHelpers";
import {
  accelerationScore,
  calculateOtwMetrics,
  calculateWeightedForecastRate,
  parseQuantity as parseForecastQuantity,
  sourceAvailabilityScore,
  stockoutUrgencyScore,
} from "../server/services/smart-target-mix/calculateWeightedForecastRate";
import {
  allocateWholeUnitsByWeight,
  confidenceForPerformance,
  parseQuantity as parseUnits,
} from "../server/services/smart-target-mix/allocateWholeUnitsByWeight";

type Line = BusinessItem["representative"];
const line = (change: Partial<Line> = {}) =>
  ({
    stockItemName: "A",
    sourceLocationId: 1,
    sourceLocationName: "Shop 1",
    sourceSelectionScore: 50,
    urgencyBand: "low",
    ...change,
  }) as Line;
const item = (stockItemId: number, change: Partial<BusinessItem> = {}): BusinessItem => ({
  stockItemId,
  representative: line({ stockItemName: `Item ${stockItemId}` }),
  sources: [],
  capacity: 100,
  itemCap: 10,
  categoryKey: 1,
  stockGroupKey: 1,
  historicalSalesQty: 0,
  weight: 1,
  businessPriorityScore: 1,
  ...change,
});
const none = new Map<number, number>();
const caps = (change: Partial<Parameters<typeof allocateWithSharedCaps>[0]> = {}) => ({
  categoryCaps: none,
  stockGroupCaps: none,
  categoryTargets: none,
  stockGroupTargets: none,
  ...change,
});

describe("sharing a transfer between items", () => {
  it("fills by weight, then priority, then name within the item limits", () => {
    const items = [item(1), item(2, { weight: 3 }), item(3, { businessPriorityScore: 5 })];
    expect([...allocateWithSharedCaps({ ...caps(), items, requested: 5 })]).toEqual([
      [2, 3],
      [3, 1],
      [1, 1],
    ]);
    expect([...allocateWithSharedCaps({ ...caps(), items: [item(1), item(2)], requested: 1 })]).toEqual([[1, 1]]);
  });
  it("stops at the category and group limits unless they are relaxed", () => {
    const items = [item(1), item(2, { categoryKey: 2 }), item(3, { stockGroupKey: 2, categoryKey: 2 })];
    const limits = caps({ categoryCaps: new Map([[1, 2]]), stockGroupCaps: new Map([[2, 1]]) });
    const total = (allocations: Map<number, number>) => [1, 2, 3].map((id) => allocations.get(id) ?? 0);
    expect(total(allocateWithSharedCaps({ ...limits, items, requested: 20 }))).toEqual([2, 10, 1]);
    expect(total(allocateWithSharedCaps({ ...limits, items, requested: 40, relaxBucketCaps: true }))).toEqual([
      10, 10, 10,
    ]);
    expect(allocateWithSharedCaps({ ...caps(), items: [item(1)], requested: 40, relaxItemCaps: true }).get(1)).toBe(40);
  });
  it("tops up earlier allocations and favours a category behind its target", () => {
    const items = [item(1), item(2, { categoryKey: 2, stockGroupKey: 2 })];
    const input = {
      ...caps({ categoryTargets: new Map([[2, 10]]), stockGroupTargets: new Map([[2, 10]]) }),
      items,
      requested: 10,
      allocations: new Map([
        [1, 4],
        [2, 0],
        [77, 1],
      ]),
    };
    const result = allocateWithSharedCaps(input);
    expect(result.get(2)).toBeGreaterThan((result.get(1) ?? 0) - 4);
    expect([...result.values()].reduce((sum, q) => sum + q, 0)).toBe(10);
    const targets = items.map((i): TargetItem => ({
      ...i,
      representative: { ...i.representative, ...rules },
      sources: [],
    }));
    expect([...allocateTarget({ ...input, items: targets }).values()].reduce((sum, q) => sum + q, 0)).toBe(10);
  });
  const rules = {
    categoryName: "C",
    stockGroupName: "G",
    businessPriorityScore: 1,
    itemBusinessCapQty: 10,
    categoryTargetSharePct: 0,
    stockGroupTargetSharePct: 0,
    finalCategorySharePct: 0,
    finalStockGroupSharePct: 0,
    mixAdjustmentReason: "",
  };
  it("prefers one source that covers everything and otherwise the best ones first", () => {
    const source = (id: number, capacity: number, change: Partial<Line> = {}) => ({
      line: line({ sourceLocationId: id, sourceLocationName: `Shop ${id}`, ...change }),
      capacity,
    });
    expect([...allocateSourcesWithMinimumSplits([source(1, 3), source(2, 9)], 8)]).toEqual([[2, 8]]);
    expect([...allocateSourcesWithMinimumSplits([source(3, 3), source(1, 3), source(2, 4), source(4, 0)], 8)]).toEqual([
      [2, 4],
      [1, 3],
      [3, 1],
    ]);
    expect([
      ...allocateSourcesWithMinimumSplits([source(1, 3), source(2, 1, { sourceSelectionScore: 90 })], 20),
    ]).toEqual([
      [2, 1],
      [1, 3],
    ]);
    expect(allocateSourcesWithMinimumSplits([source(1, 3)], 0).size).toBe(0);
    expect([...allocateSourcesWithMinimumSplits([source(1, 3), source(2, 3), source(3, 3)], 6)].length).toBe(2);
  });
  it("drops tiny quantities unless the item is urgent", () => {
    const urgent = item(2, { representative: line({ urgencyBand: "high" }) });
    const byId = new Map([
      [1, item(1)],
      [2, urgent],
      [3, item(3, { representative: line({ urgencyBand: "critical" }) })],
    ]);
    const quantities = new Map([
      [1, 1],
      [2, 1],
      [3, 1],
      [4, 1],
    ]);
    expect(removeTinyItems(quantities, byId, 2)).toMatchObject({ removedQty: 1, removedCount: 1 });
    expect([1000, 300, 60, 10].map(automaticMinimumItemQty)).toEqual([8, 5, 2, 1]);
  });
  it("weighs categories by past sales or, without them, by fallback", () => {
    const rows = [
      { key: 1, historicalSalesQty: 30, fallbackWeight: 0 },
      { key: 1, historicalSalesQty: 30, fallbackWeight: 0 },
      { key: 2, historicalSalesQty: 0, fallbackWeight: 40 },
    ];
    expect([...buildMixTargets(rows, true).shareByKey.values()]).toEqual([0.6, 0.4]);
    expect(buildMixTargets(rows, false).shareByKey.get(1)).toBeCloseTo(2 / 42);
    expect(buildMixTargets([], true).shareByKey.size).toBe(0);
  });
  it.each([parseQuantity, parseForecastQuantity, parseUnits])("reads unusable quantities as zero", (parse) => {
    expect([parse("12.5"), parse(null), parse("abc")]).toEqual([12.5, 0, 0]);
  });
});

describe("demand forecast", () => {
  it("labels the trend from the last week against the weeks before", () => {
    const trend = (sales7: number, sales30: number) => {
      const result = calculateWeightedForecastRate(sales7, sales30, sales30, 0, 0);
      return [result.trend, result.trendRatio];
    };
    expect(trend(1, 2)).toEqual(["insufficient_data", null]);
    expect(trend(5, 5)).toEqual(["accelerating", null]);
    expect(trend(0, 3)).toEqual(["declining", 0]);
    expect(trend(7, 30)).toEqual(["stable", 1]);
    expect(accelerationScore("accelerating", 2)).toBeGreaterThan(accelerationScore("declining", 0.5));
  });
  it("scores a later stockout and an available source", () => {
    expect([null, 1, 5, 10, 20, 25, 60].map((days) => stockoutUrgencyScore(days, 30))).toEqual([
      0, 25, 22, 18, 13, 8, 2,
    ]);
    expect([0, 10, 6, 4, 3, 1].map((available) => sourceAvailabilityScore(available, 4))).toEqual([0, 10, 10, 8, 6, 2]);
    expect(sourceAvailabilityScore(5, 0)).toBe(0);
  });
  it("counts stock on the way by how surely it arrives in time", () => {
    const weight = (
      eta: string | null,
      matchType: "direct" | "unknown" | "other" = "direct",
      status: string | null = null,
      days: number | null = 10
    ) => {
      const detail = {
        containerNumber: "C",
        quantity: 100,
        eta,
        trackingStatus: status,
        currentLocation: null,
        shopName: null,
        supplierName: null,
        importDate: null,
        matchType,
      };
      return calculateOtwMetrics([detail], "2026-10-01", days, 30).weightedQty;
    };
    expect(weight("2026-10-05")).toBe(95);
    expect(weight("2026-10-20")).toBe(65);
    expect(weight("2026-10-20", "direct", null, null)).toBe(95);
    expect(weight("2026-12-20")).toBe(25);
    expect(weight("2026-09-01")).toBe(20);
    expect(weight("not a date")).toBe(25);
    expect(weight(null, "direct", "Arrived at port")).toBe(100);
    expect(weight("2026-10-05", "unknown")).toBe(35);
    expect(weight("2026-09-01", "unknown")).toBe(10);
    expect(weight(null, "unknown")).toBe(15);
    expect(weight("2026-10-05", "other")).toBe(0);
  });
});

describe("whole units by weight", () => {
  it("hands out single units by priority, weight, capacity and name when shares round to zero", () => {
    const unit = (id: string, change: object = {}) => ({ id, capacity: 5, weight: 1, ...change });
    const units = [unit("b"), unit("a"), unit("c", { capacity: 6 }), unit("d", { priority: 1 })];
    expect([...allocateWholeUnitsByWeight(units, 3)]).toEqual([
      ["b", 0],
      ["a", 1],
      ["c", 1],
      ["d", 1],
    ]);
    const unweighted = [unit("a", { weight: 0, capacity: 1 }), unit("b", { weight: Number.NaN, capacity: 2 })];
    expect([...allocateWholeUnitsByWeight(unweighted, 9).values()]).toEqual([1, 2]);
    expect(allocateWholeUnitsByWeight([unit("a", { capacity: 0 })], 5).size).toBe(0);
  });
  it("trusts strong sellers most and overstock least", () => {
    type Performance = Parameters<typeof confidenceForPerformance>[0];
    const confidence = (classification: Performance["classification"], olderTransferQty = 0) =>
      confidenceForPerformance({ classification, olderTransferQty, newerTransferQty: 1 } as Performance);
    expect([confidence("strong_seller", 1), confidence("overstocked"), confidence("no_recent_sales")]).toEqual([
      0.95, 0.3, 0.2,
    ]);
  });
});
