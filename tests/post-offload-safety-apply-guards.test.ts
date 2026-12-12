/**
 * Post-offload Phase 6 apply guards
 * (server/services/factory/post-offload-safety/postOffloadSafetyImpl.ts).
 *
 * Tokens are signed and verified for real. The readiness snapshot and the
 * replay engine are replaced (as tests/factory-post-offload-impact-preview-
 * service.test.ts does for the replay engine) so each approval check can be
 * driven on its own: any mismatch must refuse BEFORE the replay engine runs.
 * The commit hook runs against the real database inside a transaction that is
 * rolled back, so the undo-log and audit SQL is exercised for real.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ buildSnapshot: vi.fn(), apply: vi.fn() }));
vi.mock("../server/services/factory/post-offload-safety/postOffloadSafetyImplBuildSnapshot", () => ({
  buildSnapshot: mocks.buildSnapshot,
}));
vi.mock("../server/services/factory/historicalCostReplay", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  applyHistoricalCostReplay: mocks.apply,
}));

import { pool } from "../server/db";
import { REPLAY_ALGORITHM_VERSION, StaleTokenError } from "../server/services/factory/historicalCostReplay";
import { historicalReplayReadinessVersion } from "../server/services/factory/historical-replay/productionReadinessV8";
import { RepairTokenConfigurationError, signRepairToken } from "../server/services/factory/repairToken";
import {
  applyPostOffloadPhase6Repair,
  InvalidPostOffloadPhase6TokenError,
  phase6ErrorStatus,
  StalePostOffloadPhase6TokenError,
} from "../server/services/factory/post-offload-safety/postOffloadSafetyImpl";
import { scopeCounts } from "../server/services/factory/post-offload-safety/postOffloadSafetyImplParseReplayScope";

const scope = {
  supplierIds: [1, 3],
  containerIdsToUpdate: [10],
  rawStockIdsToUpdate: [],
  sourceIdsToUpdate: [5],
  batchIdsToUpdate: [2],
  availableBaleIdsToUpdate: [9],
  finalizedBaleIdsToUpdate: [8],
  blockedBatches: [],
};

function payload(overrides: Record<string, unknown> = {}) {
  return {
    kind: "POST_OFFLOAD_PHASE6_REPAIR_V1",
    version: 1,
    purpose: "POST_OFFLOAD_HISTORICAL_COST_REPAIR",
    companyId: 7,
    userId: "u-1",
    releaseId: "rel-1",
    algorithmVersion: REPLAY_ALGORITHM_VERSION,
    readinessVersion: historicalReplayReadinessVersion(),
    supplierIds: [3, 1],
    scope,
    scopeRowCount: scopeCounts(scope as never).totalWritableRows,
    fingerprint: "fp",
    stateFingerprint: "sfp",
    includeCompletedBatches: true,
    includeFinalizedBales: false,
    issuedAt: Date.now(),
    expiresAt: Date.now() + 60_000,
    ...overrides,
  };
}

function readiness(overrides: Record<string, unknown> = {}) {
  return {
    status: "ready",
    productionControl: { enabled: true, releaseId: "rel-1" },
    schema: { ready: true },
    safety: { allSafetyGatesPassed: true },
    fingerprint: "fp",
    stateFingerprint: "sfp",
    ...overrides,
  };
}

const apply = (token: unknown, user = "u-1") =>
  applyPostOffloadPhase6Repair({ companyId: 7, userId: user, username: "tester", confirmationToken: token });

let committed: { undo: Record<string, unknown>[]; audit: Record<string, unknown>[] } | null;

/** Runs the commit hook on a real transaction, records what it wrote, then rolls back. */
async function realCommit(options: { onCommit: (...args: unknown[]) => Promise<void> }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await options.onCommit(client, { batches: 1 }, { before: [{ id: 9 }], after: [{ id: 9 }] });
    const undo = await client.query(
      "SELECT company_id, user_id, username, operation_type, snapshot FROM factory_recalc_undo_log WHERE company_id = 7"
    );
    const audit = await client.query(
      "SELECT action, username, record_id, changes FROM audit_log WHERE company_id = 7 AND action = 'post_offload_phase6_applied'"
    );
    committed = { undo: undo.rows, audit: audit.rows };
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
  return { batches: 1 };
}

beforeEach(() => {
  committed = null;
  mocks.buildSnapshot.mockReset();
  mocks.apply.mockReset();
  mocks.buildSnapshot.mockResolvedValue({ readiness: readiness(), scope });
  mocks.apply.mockImplementation(realCommit);
});

afterEach(() => vi.unstubAllEnvs());

describe("token refusals", () => {
  it("refuses missing, tampered and expired tokens without running the replay", async () => {
    await expect(apply(undefined)).rejects.toBeInstanceOf(InvalidPostOffloadPhase6TokenError);
    await expect(apply(signRepairToken(payload()) + "0")).rejects.toBeInstanceOf(InvalidPostOffloadPhase6TokenError);
    await expect(apply(signRepairToken(payload({ expiresAt: Date.now() - 1 })))).rejects.toThrow(/approval expired/);
    expect(mocks.buildSnapshot).not.toHaveBeenCalled();
    expect(mocks.apply).not.toHaveBeenCalled();
  });

  it("propagates a missing production signing key as a configuration error", async () => {
    const token = signRepairToken(payload());
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SESSION_SECRET", "");
    const error = await apply(token).catch((e) => e);
    expect(error).toBeInstanceOf(RepairTokenConfigurationError);
    expect(phase6ErrorStatus(error)).toBe(503);
  });

  it.each([
    ["kind", { kind: "OTHER" }],
    ["version", { version: 2 }],
    ["purpose", { purpose: "UNDO" }],
  ])("refuses a token with the wrong %s", async (_field, overrides) => {
    await expect(apply(signRepairToken(payload(overrides)))).rejects.toThrow("Unsupported post-offload Phase 6 token.");
  });

  it("refuses a malformed signed scope", async () => {
    await expect(apply(signRepairToken(payload({ scope: { supplierIds: "x" } })))).rejects.toThrow(
      /scope is malformed/
    );
  });

  it.each([
    ["company", { companyId: 8 }],
    ["algorithm", { algorithmVersion: "V1" }],
    ["readiness", { readinessVersion: "V7" }],
    ["completed batches", { includeCompletedBatches: false }],
    ["finalized bales", { includeFinalizedBales: true }],
    ["suppliers", { supplierIds: [1] }],
    ["row count", { scopeRowCount: 999 }],
  ])("refuses a token whose %s does not match", async (_field, overrides) => {
    const error = await apply(signRepairToken(payload(overrides))).catch((e) => e);
    expect(error).toBeInstanceOf(InvalidPostOffloadPhase6TokenError);
    expect(phase6ErrorStatus(error)).toBe(400);
    expect(mocks.apply).not.toHaveBeenCalled();
  });

  it("refuses a token issued to another user", async () => {
    await expect(apply(signRepairToken(payload()), "u-2")).rejects.toThrow(/does not match this user/);
  });
});

describe("stale state refusals", () => {
  it.each([
    ["production control disabled", { productionControl: { enabled: false, releaseId: "rel-1" } }],
    ["release changed", { productionControl: { enabled: true, releaseId: "rel-2" } }],
    ["schema not ready", { schema: { ready: false } }],
    ["safety gate failed", { safety: { allSafetyGatesPassed: false } }],
    ["fingerprint changed", { fingerprint: "fp2" }],
    ["state changed", { stateFingerprint: "sfp2" }],
  ])("returns 409 when %s", async (_label, overrides) => {
    mocks.buildSnapshot.mockResolvedValue({ readiness: readiness(overrides), scope });
    const error = await apply(signRepairToken(payload())).catch((e) => e);
    expect(error).toBeInstanceOf(StalePostOffloadPhase6TokenError);
    expect(phase6ErrorStatus(error)).toBe(409);
    expect(mocks.apply).not.toHaveBeenCalled();
  });

  it("returns 409 when the live scope differs from the signed one", async () => {
    mocks.buildSnapshot.mockResolvedValue({
      readiness: readiness(),
      scope: { ...scope, containerIdsToUpdate: [10, 11] },
    });
    await expect(apply(signRepairToken(payload()))).rejects.toBeInstanceOf(StalePostOffloadPhase6TokenError);
  });
});

describe("apply", () => {
  it("writes the exact undo log and audit row inside the replay commit", async () => {
    const result = await apply(signRepairToken(payload()));
    expect(result).toMatchObject({ success: true, status: "ready", applied: { batches: 1 } });
    expect(result.undoLogId).toBeGreaterThan(0);
    expect(mocks.apply).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: 7,
        supplierIds: [1, 3],
        includeCompletedBatches: true,
        includeFinalizedBales: false,
        expectedFingerprint: "fp",
        issuedByUserId: "u-1",
        tokenHash: expect.stringMatching(/^[0-9a-f]{64}$/),
      })
    );
    expect(committed?.undo).toEqual([
      expect.objectContaining({
        company_id: 7,
        user_id: "u-1",
        username: "tester",
        operation_type: "HISTORICAL_REPLAY_EXACT",
      }),
    ]);
    expect(committed?.undo[0].snapshot).toMatchObject({ kind: "HISTORICAL_REPLAY_EXACT_V1", baleIds: [9] });
    expect(committed?.audit).toEqual([expect.objectContaining({ record_id: result.undoLogId })]);
    expect(committed?.audit[0].changes).toMatchObject({ releaseId: "rel-1", finalizedBalesExcluded: 1 });
  });

  it("still commits when the session has no username, auditing the user id instead", async () => {
    await applyPostOffloadPhase6Repair({ companyId: 7, userId: "u-1", confirmationToken: signRepairToken(payload()) });
    expect(committed?.undo[0]).toMatchObject({ username: null });
    expect(committed?.audit).toEqual([expect.objectContaining({ username: "u-1" })]);
  });

  it("rolls back when the undo log returns no id", async () => {
    const queries: string[] = [];
    mocks.apply.mockImplementation(async (options: { onCommit: (...args: unknown[]) => Promise<void> }) => {
      const executor = {
        query: async (text: string) => {
          queries.push(text);
          return { rows: [] };
        },
      };
      await options.onCommit(executor, {}, { before: [], after: [] });
      return {};
    });
    await expect(apply(signRepairToken(payload()))).rejects.toThrow(/could not persist its exact undo log/);
    expect(queries).toHaveLength(1);
  });

  it("refuses to report success when the replay never ran the commit hook", async () => {
    mocks.apply.mockResolvedValue({ batches: 0 });
    await expect(apply(signRepairToken(payload()))).rejects.toThrow(/without an exact undo identifier/);
  });

  it.each([
    [new Error("db down"), "db down"],
    ["timeout", "timeout"],
  ])("reports a committed repair whose verification failed (%s)", async (failure, text) => {
    mocks.buildSnapshot.mockResolvedValueOnce({ readiness: readiness(), scope }).mockRejectedValueOnce(failure);
    const error = await apply(signRepairToken(payload())).catch((e) => e);
    expect(error.message).toContain(`post-commit verification failed: ${text}`);
    expect(error).toMatchObject({
      code: "POST_OFFLOAD_PHASE6_POST_COMMIT_VERIFICATION_FAILED",
      repairCommitted: true,
      applied: { batches: 1 },
    });
    expect(error.undoLogId).toBeGreaterThan(0);
    expect(phase6ErrorStatus(error)).toBe(500);
  });
});

describe("phase6ErrorStatus", () => {
  it("maps replay conflicts to 409 and anything else to 500", () => {
    expect(phase6ErrorStatus(new StaleTokenError("stale"))).toBe(409);
    for (const code of ["STALE_TOKEN", "HISTORICAL_REPLAY_SCOPE_VIOLATION", "HISTORICAL_REPLAY_INVARIANT_VIOLATION"]) {
      expect(phase6ErrorStatus(Object.assign(new Error("x"), { code }))).toBe(409);
    }
    expect(phase6ErrorStatus(new Error("boom"))).toBe(500);
    expect(phase6ErrorStatus(null)).toBe(500);
  });
});
