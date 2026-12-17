import { describe, expect, it } from "vitest";
import {
  computeReplayFingerprint,
  loadReplayAuthoritativeInputDigest,
} from "../server/services/factory/historicalCostReplay";
import type { ReplayPreviewWithAuthoritativeDigest } from "../server/services/factory/historical-replay/fingerprint";
import type {
  ReplayQueryExecutor,
  ReplaySummary,
  ReplayWriteScope,
} from "../server/services/factory/historical-replay/types";

describe("Historical Replay authoritative digest", () => {
  it("uses only the supplied executor and produces a deterministic digest", async () => {
    const calls: Array<{ sql: string; params?: unknown[] }> = [];
    const executor: ReplayQueryExecutor = {
      query: async <T>(sql: string, params?: unknown[]) => {
        calls.push({ sql, params });
        return { rows: [{ row_count: "1", row_digest: "abc123" }] as T[] };
      },
    };
    const first = await loadReplayAuthoritativeInputDigest(executor, 7);
    const second = await loadReplayAuthoritativeInputDigest(executor, 7);
    expect(first.digest).toBe(second.digest);
    expect(Object.keys(first.counts).length).toBeGreaterThan(10);
    expect(calls.every((call) => call.params?.[0] === 7)).toBe(true);
  });

  it("changes the replay fingerprint when the authoritative digest changes", () => {
    // The fingerprint never reads the summary's figures, so an empty one suffices.
    const base: ReplayPreviewWithAuthoritativeDigest = {
      summary: {} as ReplaySummary,
      supplierRows: [],
      containerRows: [],
      sourceRows: [],
      batchRows: [],
      authoritativeInputDigest: "a",
      authoritativeInputCounts: {},
    };
    const scope: ReplayWriteScope = {
      supplierIds: [1],
      containerIdsToUpdate: [],
      rawStockIdsToUpdate: [],
      sourceIdsToUpdate: [],
      batchIdsToUpdate: [],
      availableBaleIdsToUpdate: [],
      finalizedBaleIdsToUpdate: [],
      blockedBatches: [],
    };
    const first = computeReplayFingerprint(
      7,
      [1],
      base,
      {
        includeCompletedBatches: false,
        includeFinalizedBales: false,
      },
      scope
    );
    const changed: ReplayPreviewWithAuthoritativeDigest = { ...base, authoritativeInputDigest: "b" };
    const second = computeReplayFingerprint(
      7,
      [1],
      changed,
      {
        includeCompletedBatches: false,
        includeFinalizedBales: false,
      },
      scope
    );
    expect(first).not.toBe(second);
  });
});
