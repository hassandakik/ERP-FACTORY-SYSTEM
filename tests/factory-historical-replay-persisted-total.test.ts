import { describe, expect, it } from "vitest";
import { normalizePreviewPersistedContainerTotals } from "../server/services/factory/historicalCostReplay";
import type {
  HistoricalReplayPreviewResult,
  ReplayContainerRow,
  ReplayQueryExecutor,
  ReplaySummary,
} from "../server/services/factory/historical-replay/types";

/** A preview carrying only the summary figure and container columns the normalizer reads. */
type PreviewDouble = Omit<HistoricalReplayPreviewResult, "summary" | "containerRows"> & {
  summary: Partial<ReplaySummary>;
  containerRows: Partial<ReplayContainerRow>[];
};

describe("Historical Replay persisted container targets", () => {
  it("uses rate_per_kg_usd and final_payable_amount_usd instead of raw-stock/reconstructed values", async () => {
    const executor = {
      query: async (sql: string, params?: unknown[]) => {
        expect(sql).toContain("rate_per_kg_usd");
        expect(sql).toContain("final_payable_amount_usd");
        expect(params).toEqual([7, [10]]);
        return {
          rows: [
            {
              id: 10,
              rate_per_kg_usd: "2.500000",
              final_payable_amount_usd: "2580.000000",
            },
          ],
        };
      },
    } as ReplayQueryExecutor;
    const previewDouble1: PreviewDouble = {
      summary: { canonicalContainerMismatches: 0 },
      supplierRows: [],
      sourceRows: [],
      batchRows: [],
      containerRows: [
        {
          containerId: 10,
          supplierId: 1,
          storedCostPerKgUsd: 2.25,
          storedTotalUsd: 2450,
          canonicalCostPerKgUsd: 2.5,
          canonicalTotalUsd: 2580,
          safeToRepair: true,
        },
      ],
    };
    const preview = previewDouble1 as HistoricalReplayPreviewResult;

    const normalized = await normalizePreviewPersistedContainerTotals(executor, 7, preview);
    expect(normalized.containerRows[0].storedCostPerKgUsd).toBe(2.5);
    expect(normalized.containerRows[0].storedTotalUsd).toBe(2580);
    expect(normalized.summary.canonicalContainerMismatches).toBe(0);
  });

  it("detects a persisted container rate mismatch even when raw-stock matched", async () => {
    const executor = {
      query: async () => ({
        rows: [
          {
            id: 10,
            rate_per_kg_usd: "2.250000",
            final_payable_amount_usd: "2580.000000",
          },
        ],
      }),
    } as ReplayQueryExecutor;
    const previewDouble2: PreviewDouble = {
      summary: { canonicalContainerMismatches: 0 },
      supplierRows: [],
      sourceRows: [],
      batchRows: [],
      containerRows: [
        {
          containerId: 10,
          supplierId: 1,
          storedCostPerKgUsd: 2.5,
          storedTotalUsd: 2580,
          canonicalCostPerKgUsd: 2.5,
          canonicalTotalUsd: 2580,
          safeToRepair: true,
        },
      ],
    };
    const preview = previewDouble2 as HistoricalReplayPreviewResult;
    const normalized = await normalizePreviewPersistedContainerTotals(executor, 7, preview);
    expect(normalized.summary.canonicalContainerMismatches).toBe(1);
  });
});
