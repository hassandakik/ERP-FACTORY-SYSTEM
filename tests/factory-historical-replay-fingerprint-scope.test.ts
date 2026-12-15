import { describe, expect, it } from "vitest";
import { computeReplayFingerprint } from "../server/services/factory/historicalCostReplay";
import type { ReplaySummary, ReplayWriteScope } from "../server/services/factory/historical-replay/types";
import type { ReplayPreviewWithAuthoritativeDigest } from "../server/services/factory/historical-replay/fingerprint";

describe("Historical Replay fingerprint scope binding", () => {
  it("changes when an exact source ID changes", () => {
    // The fingerprint reads the digest and the row lists; the summary figures play no part here.
    const previewDouble: Omit<ReplayPreviewWithAuthoritativeDigest, "summary"> & { summary: Partial<ReplaySummary> } = {
      summary: {},
      supplierRows: [],
      containerRows: [],
      sourceRows: [],
      batchRows: [],
      authoritativeInputDigest: "digest",
      authoritativeInputCounts: {},
    };
    const preview = previewDouble as ReplayPreviewWithAuthoritativeDigest;
    const scope: ReplayWriteScope = {
      supplierIds: [1],
      containerIdsToUpdate: [],
      rawStockIdsToUpdate: [],
      sourceIdsToUpdate: [30],
      batchIdsToUpdate: [],
      availableBaleIdsToUpdate: [],
      finalizedBaleIdsToUpdate: [],
      blockedBatches: [],
    };
    const first = computeReplayFingerprint(
      7,
      [1],
      preview,
      {
        includeCompletedBatches: false,
        includeFinalizedBales: false,
      },
      scope
    );
    const second = computeReplayFingerprint(
      7,
      [1],
      preview,
      {
        includeCompletedBatches: false,
        includeFinalizedBales: false,
      },
      { ...scope, sourceIdsToUpdate: [31] }
    );
    expect(first).not.toBe(second);
  });
});
