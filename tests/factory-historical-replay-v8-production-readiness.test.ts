import { describe, expect, it } from "vitest";
import {
  HISTORICAL_REPLAY_APPLY_MODE_ENV,
  HISTORICAL_REPLAY_APPLY_MODE_VALUE,
  HISTORICAL_REPLAY_RELEASE_ID_ENV,
  readHistoricalReplayProductionControl,
} from "../server/services/factory/historical-replay/productionReadinessV8";
import {
  clearHistoricalReplayPreparations,
  freezeHistoricalReplayApplyRequest,
  rememberHistoricalReplayPreparation,
} from "../client/src/lib/historicalReplayPreparedRequest";

describe("Historical Replay V8 production readiness", () => {
  it("keeps production apply disabled unless both exact controls are configured", () => {
    const disabled = readHistoricalReplayProductionControl({});
    expect(disabled.enabled).toBe(false);
    expect(disabled.releaseId).toBeNull();
    expect(disabled.configurationErrors.length).toBeGreaterThan(0);

    const enabled = readHistoricalReplayProductionControl({
      [HISTORICAL_REPLAY_APPLY_MODE_ENV]: HISTORICAL_REPLAY_APPLY_MODE_VALUE,
      [HISTORICAL_REPLAY_RELEASE_ID_ENV]: "2026-07-26-replay-01",
    });
    expect(enabled).toEqual({
      enabled: true,
      releaseId: "2026-07-26-replay-01",
      configurationErrors: [],
    });
  });
  it("freezes the second signed token with the server-prepared request", () => {
    clearHistoricalReplayPreparations();
    expect(
      rememberHistoricalReplayPreparation({
        confirmationToken: "prepared-token",
        safeSupplierIds: [8, 3],
        frozenOptions: {
          includeCompletedBatches: true,
          includeFinalizedBales: false,
        },
        algorithmVersion: "HISTORICAL_COST_REPLAY_V7_INVENTORY_OWNERSHIP_FINAL",
        fingerprint: "scope-fingerprint",
        applyAuthorizationToken: "v8-authorization",
        productionReleaseId: "2026-07-26-replay-01",
      })
    ).toBe(true);

    expect(
      freezeHistoricalReplayApplyRequest("POST", "/api/factory/raw-stock/recalc/historical-replay/apply", {
        confirmationToken: "prepared-token",
        supplierIds: [999],
      })
    ).toEqual({
      dryRun: false,
      confirmationToken: "prepared-token",
      supplierIds: [3, 8],
      includeCompletedBatches: true,
      includeFinalizedBales: false,
      algorithmVersion: "HISTORICAL_COST_REPLAY_V7_INVENTORY_OWNERSHIP_FINAL",
      fingerprint: "scope-fingerprint",
      applyAuthorizationToken: "v8-authorization",
      productionReleaseId: "2026-07-26-replay-01",
    });
  });
});
