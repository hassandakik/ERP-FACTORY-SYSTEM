import { describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  poolQuery: vi.fn(),
}));

vi.mock("../server/db", () => ({
  pool: { query: harness.poolQuery },
}));

import {
  buildHistoricalReplayScope,
  buildNotFinalizedClause,
  computeReplayFingerprint,
  normalizeReplayWriteScope,
  replayWriteScopesEqual,
} from "../server/services/factory/historical-replay/selectedScope";
import type {
  HistoricalReplayPreviewResult,
  ReplayBatchRow,
  ReplayContainerRow,
  ReplaySourceRow,
  ReplaySummary,
  ReplaySupplierRow,
} from "../server/services/factory/historical-replay/types";

// Complete preview rows: each test names the fields it is about and the rest
// take neutral values (falsy flags, null optionals, zero counts).
const supplierRow = (row: Partial<ReplaySupplierRow> & Pick<ReplaySupplierRow, "supplierId">): ReplaySupplierRow => ({
  supplierName: "",
  startingRate: 0,
  endingExpectedRate: 0,
  currentStoredRate: 0,
  replayRemainingKg: 0,
  authoritativeRemainingKg: 0,
  safeToRepair: false,
  reasons: [],
  eventCount: 0,
  affectedContainerCount: 0,
  affectedSourceCount: 0,
  affectedBatchCount: 0,
  affectedBaleCount: 0,
  ...row,
});
const sourceRow = (row: Partial<ReplaySourceRow> & Pick<ReplaySourceRow, "sourceId" | "batchId">): ReplaySourceRow => ({
  batchCode: "",
  batchDate: null,
  supplierId: null,
  containerId: null,
  pricingBasis: "",
  storedCostPerKg: 0,
  expectedHistoricalCostPerKg: 0,
  storedTotalCost: 0,
  expectedTotalCost: 0,
  weightKg: 0,
  safeToRepair: false,
  reason: null,
  ...row,
});
const batchRow = (row: Partial<ReplayBatchRow> & Pick<ReplayBatchRow, "batchId">): ReplayBatchRow => ({
  batchCode: "",
  status: "",
  batchDate: null,
  storedCostPerKg: 0,
  expectedCostPerKg: 0,
  storedTotalCost: 0,
  expectedTotalCost: 0,
  affectedBales: 0,
  ...row,
});
const containerRow = (
  row: Partial<ReplayContainerRow> & Pick<ReplayContainerRow, "containerId">
): ReplayContainerRow => ({
  containerNumber: "",
  status: "",
  supplierId: null,
  eventDate: null,
  storedCostPerKgUsd: 0,
  canonicalCostPerKgUsd: 0,
  storedTotalUsd: 0,
  canonicalTotalUsd: 0,
  fxUnresolved: false,
  safeToRepair: false,
  reason: null,
  scanReason: "ACTIVE_RAW_STOCK",
  ...row,
});
const EMPTY_SUMMARY: ReplaySummary = {
  totalReceivedContainers: 0,
  containersScanned: 0,
  omittedContainers: 0,
  canonicalContainerMismatches: 0,
  suppliersScanned: 0,
  safeSuppliers: 0,
  manualReviewSuppliers: 0,
  supplierPricedSourcesScanned: 0,
  sourceMismatches: 0,
  batchesToUpdate: 0,
  completedBatchesToUpdate: 0,
  balesToUpdate: 0,
  finalizedBalesToUpdate: 0,
  unresolvedFx: 0,
  missingDates: 0,
  quantityTimelineMismatches: 0,
  ambiguousEventOrdering: 0,
  scanCoverageError: false,
};

describe("phase 31 selected historical replay scope function gaps", () => {
  it("builds the finalized-bale SQL clause for both replay modes", () => {
    expect(buildNotFinalizedClause(true)).toBe("status NOT IN ('DELETED','REMOVED')");

    const availableOnly = buildNotFinalizedClause(false);
    expect(availableOnly).toContain("dispatch_batch_id IS NULL");
    expect(availableOnly).toContain("customer_order_bales");
    expect(availableOnly).toContain("factory_invoice_loading_bales");
    expect(availableOnly).toContain("status NOT IN ('DELETED','REMOVED'");
  });

  it("normalizes write scopes deterministically and compares equivalent scopes", () => {
    const unordered = {
      supplierIds: [9, 2, 9],
      containerIdsToUpdate: [30, 10, 30],
      rawStockIdsToUpdate: [8, 3, 8],
      sourceIdsToUpdate: [22, 11, 22],
      batchIdsToUpdate: [6, 4, 6],
      availableBaleIdsToUpdate: [1002, 1001, 1002],
      finalizedBaleIdsToUpdate: [2002, 2001, 2002],
      blockedBatches: [
        { batchId: 8, batchCode: "B-8", reasons: ["z", "a", "a"] },
        { batchId: 3, batchCode: "B-3", reasons: ["manual", "manual"] },
      ],
    };

    const normalized = normalizeReplayWriteScope(unordered);
    expect(normalized).toEqual({
      supplierIds: [2, 9],
      containerIdsToUpdate: [10, 30],
      rawStockIdsToUpdate: [3, 8],
      sourceIdsToUpdate: [11, 22],
      batchIdsToUpdate: [4, 6],
      availableBaleIdsToUpdate: [1001, 1002],
      finalizedBaleIdsToUpdate: [2001, 2002],
      blockedBatches: [
        { batchId: 3, batchCode: "B-3", reasons: ["manual"] },
        { batchId: 8, batchCode: "B-8", reasons: ["a", "z"] },
      ],
    });

    expect(replayWriteScopesEqual(unordered, normalized)).toBe(true);
    expect(
      replayWriteScopesEqual(normalized, {
        ...normalized,
        sourceIdsToUpdate: [11, 23],
      })
    ).toBe(false);
  });

  it("fingerprints only the selected/scope rows and stays stable across input ordering", () => {
    const supplierRows = [
      supplierRow({
        supplierId: 9,
        endingExpectedRate: 0.62,
        replayRemainingKg: 90,
        authoritativeRemainingKg: 90,
        currentStoredRate: 0.61,
        safeToRepair: true,
      }),
      supplierRow({
        supplierId: 2,
        endingExpectedRate: 0.51,
        replayRemainingKg: 120,
        authoritativeRemainingKg: 120,
        currentStoredRate: 0.5,
        safeToRepair: true,
      }),
      supplierRow({
        supplierId: 77,
        endingExpectedRate: 9,
        replayRemainingKg: 1,
        authoritativeRemainingKg: 1,
        currentStoredRate: 9,
        safeToRepair: false,
      }),
    ];
    const sourceRows = [
      sourceRow({
        sourceId: 22,
        batchId: 6,
        supplierId: 9,
        containerId: 30,
        pricingBasis: "SUPPLIER_LOCKED_RATE",
        weightKg: 20,
        storedCostPerKg: 0.61,
        expectedHistoricalCostPerKg: 0.62,
      }),
      sourceRow({
        sourceId: 11,
        batchId: 4,
        supplierId: 2,
        containerId: 10,
        pricingBasis: "SUPPLIER_LOCKED_RATE",
        weightKg: 10,
        storedCostPerKg: 0.5,
        expectedHistoricalCostPerKg: 0.51,
      }),
      sourceRow({
        sourceId: 99,
        batchId: 99,
        supplierId: 77,
        containerId: 99,
        pricingBasis: "SUPPLIER_LOCKED_RATE",
        weightKg: 1,
        storedCostPerKg: 9,
        expectedHistoricalCostPerKg: 9,
      }),
    ];
    const batchRows = [
      batchRow({
        batchId: 6,
        status: "ACTIVE",
        storedCostPerKg: 0.61,
        expectedCostPerKg: 0.62,
        storedTotalCost: 61,
        expectedTotalCost: 62,
      }),
      batchRow({
        batchId: 4,
        status: "COMPLETED",
        storedCostPerKg: 0.5,
        expectedCostPerKg: 0.51,
        storedTotalCost: 50,
        expectedTotalCost: 51,
      }),
    ];
    const containerRows = [
      containerRow({
        containerId: 30,
        supplierId: 9,
        storedCostPerKgUsd: 0.61,
        canonicalCostPerKgUsd: 0.62,
        storedTotalUsd: 610,
        canonicalTotalUsd: 620,
        safeToRepair: true,
      }),
      containerRow({
        containerId: 10,
        supplierId: 2,
        storedCostPerKgUsd: 0.5,
        canonicalCostPerKgUsd: 0.51,
        storedTotalUsd: 500,
        canonicalTotalUsd: 510,
        safeToRepair: true,
      }),
    ];

    const preview: HistoricalReplayPreviewResult = {
      summary: EMPTY_SUMMARY,
      supplierRows,
      sourceRows,
      batchRows,
      containerRows,
    };
    const scope = normalizeReplayWriteScope({
      supplierIds: [9, 2],
      containerIdsToUpdate: [30, 10],
      rawStockIdsToUpdate: [8, 3],
      sourceIdsToUpdate: [22, 11],
      batchIdsToUpdate: [6, 4],
      availableBaleIdsToUpdate: [1002, 1001],
      finalizedBaleIdsToUpdate: [2002, 2001],
      blockedBatches: [{ batchId: 6, batchCode: "B-6", reasons: ["rate"] }],
    });

    const first = computeReplayFingerprint(
      7,
      [9, 2, 9],
      preview,
      { includeCompletedBatches: true, includeFinalizedBales: false },
      scope
    );
    const reorderedPreview = {
      ...preview,
      supplierRows: [...supplierRows].reverse(),
      sourceRows: [...sourceRows].reverse(),
      batchRows: [...batchRows].reverse(),
      containerRows: [...containerRows].reverse(),
    };
    const second = computeReplayFingerprint(
      7,
      [2, 9],
      reorderedPreview,
      { includeCompletedBatches: true, includeFinalizedBales: false },
      { ...scope, supplierIds: [2, 9], sourceIdsToUpdate: [11, 22] }
    );

    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(second).toBe(first);

    const changedPreview = {
      ...reorderedPreview,
      supplierRows: supplierRows.map((row) => (row.supplierId === 2 ? { ...row, endingExpectedRate: 0.52 } : row)),
    };
    const changed = computeReplayFingerprint(
      7,
      [2, 9],
      changedPreview,
      { includeCompletedBatches: true, includeFinalizedBales: false },
      scope
    );
    expect(changed).not.toBe(first);
  });

  it("returns the canonical empty write scope without querying when no suppliers are selected", async () => {
    const executor = { query: vi.fn() };

    await expect(
      buildHistoricalReplayScope({
        companyId: 7,
        selectedSupplierIds: new Set<number>(),
        includeCompletedBatches: false,
        includeFinalizedBales: false,
        executor: executor,
      })
    ).resolves.toEqual({
      supplierIds: [],
      containerIdsToUpdate: [],
      rawStockIdsToUpdate: [],
      sourceIdsToUpdate: [],
      batchIdsToUpdate: [],
      availableBaleIdsToUpdate: [],
      finalizedBaleIdsToUpdate: [],
      blockedBatches: [],
    });
    expect(executor.query).not.toHaveBeenCalled();
  });
});
