import { describe, expect, it } from "vitest";
import { buildSelectedSupplierCorrectionPlan } from "../server/services/factory/historical-replay/closureFinal";
import type { BatchInfo, SourceInfo } from "../server/services/factory/historical-replay/types";

const SUPPLIER = 4;
const batch = (batchId: number): BatchInfo => ({
  batchId,
  batchCode: `B${batchId}`,
  batchDate: "2026-01-01",
  status: "completed",
  createdAt: batchId,
  storedCostPerKg: 1,
  storedTotalCost: 10,
  totalWeightKg: 10,
});
const source = (sourceId: number, batchId: number, change: Partial<SourceInfo> = {}): SourceInfo => ({
  sourceId,
  batchId,
  batchCode: `B${batchId}`,
  batchDate: "2026-01-01",
  supplierId: SUPPLIER,
  containerId: null,
  sourceBatchId: null,
  weightKg: 10,
  storedCostPerKg: 1,
  storedTotalCost: 10,
  pricingBasis: "SUPPLIER_LOCKED_RATE",
  inventorySupplierId: SUPPLIER,
  ...change,
});
const from = (sourceId: number, batchId: number, sourceBatchId: number | null, change: Partial<SourceInfo> = {}) =>
  source(sourceId, batchId, {
    pricingBasis: "BATCH",
    supplierId: null,
    inventorySupplierId: null,
    sourceBatchId,
    ...change,
  });
const plan = (sourceInfos: SourceInfo[], batches: number[], rates: [string, number][] = [[`${SUPPLIER}:1`, 2]]) =>
  buildSelectedSupplierCorrectionPlan({
    batchInfoMap: new Map(batches.map((id) => [id, batch(id)])),
    sourceInfos,
    selectedSupplierIds: new Set([SUPPLIER]),
    expectedRateAtBatch: new Map(rates),
    canonicalRateByContainer: new Map([[50, 3]]),
  });
const reasons = (result: ReturnType<typeof plan>) => result.blockedBatches.map((b) => [b.batchId, b.reasons[0]]);

describe("historical cost replay dependencies", () => {
  it("passes a corrected cost down a chain of batches", () => {
    const result = plan([source(1, 1), from(2, 2, 1), from(3, 3, 2), from(4, 3, 1)], [1, 2, 3]);
    expect(result.allBatchPlans.map((p) => [p.batchId, p.expectedCostPerKg])).toEqual([
      [1, 2],
      [2, 2],
      [3, 2],
    ]);
    expect(result.blockedBatches).toEqual([]);
    expect(result.sourceCorrections.get(4)).toMatchObject({ expectedCostPerKg: 2, expectedTotalCost: 20 });
  });
  it("keeps the stored cost of an input from outside the corrected chain", () => {
    const result = plan([source(1, 1), from(2, 1, 9, { storedCostPerKg: 4 })], [1, 9]);
    expect(result.allBatchPlans[0]).toMatchObject({ expectedCostPerKg: 3, expectedTotalCost: 60 });
    const other = source(2, 1, { supplierId: 77, inventorySupplierId: 77, storedCostPerKg: 6 });
    expect(plan([source(1, 1), other], [1]).allBatchPlans[0].expectedCostPerKg).toBe(4);
  });
  it.each<[string, SourceInfo, string]>([
    ["a supplier without a rate", source(1, 1), "MISSING_SUPPLIER_RATE"],
    [
      "a direct container that is missing",
      source(1, 1, { pricingBasis: "CONTAINER_DIRECT" }),
      "DIRECT_CONTAINER_MISSING",
    ],
    [
      "a container without a rate",
      source(1, 1, { pricingBasis: "CONTAINER_DIRECT", containerId: 51 }),
      "UNRESOLVED_FX",
    ],
    ["a source without weight", source(1, 1, { weightKg: 0 }), "ZERO_WEIGHT_SOURCE"],
  ])("blocks %s and everything made from it", (_name, broken, reason) => {
    const result = plan([broken, from(2, 2, 1), from(3, 3, 2)], [1, 2, 3], []);
    expect(reasons(result)).toEqual([
      [1, reason],
      [2, "UPSTREAM_BATCH_BLOCKED"],
      [3, "UPSTREAM_BATCH_BLOCKED"],
    ]);
    expect(result.allBatchPlans).toEqual([]);
    expect(result.sourceCorrections.size).toBe(0);
  });
  it("blocks a manual source and an input batch that no longer exists", () => {
    const manual = source(2, 1, { pricingBasis: "MANUAL_REVIEW" });
    expect(reasons(plan([source(1, 1), manual], [1]))).toEqual([[1, "MANUAL_REVIEW_SOURCE"]]);
    expect(reasons(plan([source(1, 1), from(2, 1, 9)], [1]))).toEqual([[1, "UPSTREAM_BATCH_MISSING"]]);
    expect(reasons(plan([source(1, 1), from(2, 1, null)], [1]))).toEqual([[1, "UPSTREAM_BATCH_MISSING"]]);
  });
  it("blocks batches that feed each other, but not the clean one beside them", () => {
    const rates: [string, number][] = [
      [`${SUPPLIER}:1`, 2],
      [`${SUPPLIER}:3`, 2],
    ];
    const result = plan([source(1, 1), from(2, 1, 2), from(3, 2, 1), source(4, 3)], [1, 2, 3], rates);
    expect(reasons(result)).toEqual([
      [1, "BATCH_DEPENDENCY_CYCLE"],
      [2, "BATCH_DEPENDENCY_CYCLE"],
    ]);
    expect(result.changedBatchCorrections.map((c) => c.batchId)).toEqual([3]);
  });
  it("skips a batch whose own record is missing", () => {
    expect(plan([source(1, 1)], [])).toMatchObject({ allBatchPlans: [], blockedBatches: [] });
    expect(plan([source(1, 1, { weightKg: 0 })], []).blockedBatches).toEqual([]);
  });
});
