import { describe, expect, it } from "vitest";
import {
  buildSelectedSupplierCorrectionPlan,
  type BatchInfo,
  type SourceInfo,
} from "../server/services/factory/historicalCostReplay";

describe("Historical Replay dependency graph", () => {
  it("does not treat two source rows from the same upstream batch as a cycle", () => {
    const batches = new Map<number, BatchInfo>([
      [
        10,
        {
          batchId: 10,
          batchCode: "B10",
          batchDate: "2026-01-01",
          status: "ACTIVE",
          createdAt: 1,
          storedCostPerKg: 1,
          storedTotalCost: 100,
          totalWeightKg: 100,
        },
      ],
      [
        20,
        {
          batchId: 20,
          batchCode: "B20",
          batchDate: "2026-01-02",
          status: "ACTIVE",
          createdAt: 2,
          storedCostPerKg: 1,
          storedTotalCost: 100,
          totalWeightKg: 100,
        },
      ],
    ]);
    const sources: SourceInfo[] = [
      {
        sourceId: 1,
        batchId: 10,
        batchCode: "B10",
        batchDate: "2026-01-01",
        supplierId: 1,
        containerId: 100,
        sourceBatchId: null,
        weightKg: 100,
        storedCostPerKg: 1,
        storedTotalCost: 100,
        pricingBasis: "SUPPLIER_LOCKED_RATE",
        inventorySupplierId: 1,
      },
      {
        sourceId: 2,
        batchId: 20,
        batchCode: "B20",
        batchDate: "2026-01-02",
        supplierId: null,
        containerId: null,
        sourceBatchId: 10,
        weightKg: 40,
        storedCostPerKg: 1,
        storedTotalCost: 40,
        pricingBasis: "BATCH",
        inventorySupplierId: null,
      },
      {
        sourceId: 3,
        batchId: 20,
        batchCode: "B20",
        batchDate: "2026-01-02",
        supplierId: null,
        containerId: null,
        sourceBatchId: 10,
        weightKg: 60,
        storedCostPerKg: 1,
        storedTotalCost: 60,
        pricingBasis: "BATCH",
        inventorySupplierId: null,
      },
    ];

    const plan = buildSelectedSupplierCorrectionPlan({
      batchInfoMap: batches,
      sourceInfos: sources,
      selectedSupplierIds: new Set([1]),
      expectedRateAtBatch: new Map([["1:10", 2]]),
      canonicalRateByContainer: new Map(),
    });

    expect(plan.blockedBatches).toEqual([]);
    expect(plan.changedBatchCorrections.map((row) => row.batchId)).toEqual([10, 20]);
    expect([...plan.sourceCorrections.keys()].sort((a, b) => a - b)).toEqual([1, 2, 3]);
  });

  it("blocks batches that consume each other instead of replaying a cycle", () => {
    const batch = (batchId: number, createdAt: number): BatchInfo => ({
      batchId,
      batchCode: `B${batchId}`,
      batchDate: "2026-01-01",
      status: "ACTIVE",
      createdAt,
      storedCostPerKg: 1,
      storedTotalCost: 100,
      totalWeightKg: 100,
    });
    const source = (sourceId: number, batchId: number, from: Partial<SourceInfo>): SourceInfo => ({
      sourceId,
      batchId,
      batchCode: `B${batchId}`,
      batchDate: "2026-01-01",
      supplierId: null,
      containerId: null,
      sourceBatchId: null,
      weightKg: 50,
      storedCostPerKg: 1,
      storedTotalCost: 50,
      pricingBasis: "BATCH",
      inventorySupplierId: null,
      ...from,
    });
    const plan = buildSelectedSupplierCorrectionPlan({
      batchInfoMap: new Map([
        [10, batch(10, 1)],
        [20, batch(20, 2)],
      ]),
      sourceInfos: [
        source(1, 10, {
          supplierId: 1,
          containerId: 100,
          pricingBasis: "SUPPLIER_LOCKED_RATE",
          inventorySupplierId: 1,
        }),
        source(2, 10, { sourceBatchId: 20 }),
        source(3, 20, { sourceBatchId: 10 }),
      ],
      selectedSupplierIds: new Set([1]),
      expectedRateAtBatch: new Map([["1:10", 2]]),
      canonicalRateByContainer: new Map(),
    });

    expect(plan.blockedBatches.map((row) => [row.batchId, row.reasons])).toEqual(
      expect.arrayContaining([
        [10, ["BATCH_DEPENDENCY_CYCLE"]],
        [20, ["BATCH_DEPENDENCY_CYCLE"]],
      ])
    );
  });
});
