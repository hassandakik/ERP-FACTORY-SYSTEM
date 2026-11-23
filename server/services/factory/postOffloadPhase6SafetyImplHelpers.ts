// Extracted from ./postOffloadPhase6SafetyImpl.ts
import { REPLAY_ALGORITHM_VERSION } from "./historicalCostReplay";
import { REPAIR_TOKEN_TTL_MS, signRepairToken } from "./repairToken";
import {
  PHASE6_TOKEN_KIND,
  PHASE6_TOKEN_VERSION,
  type PostOffloadPhase6TokenPayload,
  type PreparedPostOffloadPhase6Repair,
} from "./postOffloadPhase6SafetyImplParseReplayScope";
import { buildSnapshot } from "./postOffloadPhase6SafetyImplBuildSnapshot";

export async function preparePostOffloadPhase6Repair(params: {
  companyId: number;
  userId: string;
  supplierIds?: unknown;
}): Promise<PreparedPostOffloadPhase6Repair> {
  const snapshot = await buildSnapshot({
    companyId: params.companyId,
    requestedSupplierIds: params.supplierIds,
  });
  const readiness = snapshot.readiness;
  if (!readiness.automaticRepairEligible || !readiness.productionControl.releaseId || !readiness.fingerprint) {
    return {
      dryRun: true,
      status: readiness.status,
      confirmationToken: null,
      expiresInMs: null,
      readiness,
      frozenScope: snapshot.scope,
      frozenOptions: {
        includeCompletedBatches: true,
        includeFinalizedBales: false,
      },
      instructions:
        readiness.status === "ready"
          ? "No post-offload historical cost repair is required."
          : readiness.status === "blocked"
            ? "Apply is blocked. Resolve every production-control, schema, safety, FX, or scope blocker and run the dry-run again."
            : "Repair is still required, but no automatic historical cost scope is eligible. Repair the reported charge, accounting, reversal, or raw-stock integrity issues and run readiness again.",
    };
  }
  const issuedAt = Date.now();
  const payload: PostOffloadPhase6TokenPayload = {
    kind: PHASE6_TOKEN_KIND,
    version: PHASE6_TOKEN_VERSION,
    purpose: "POST_OFFLOAD_HISTORICAL_COST_REPAIR",
    companyId: params.companyId,
    userId: params.userId,
    releaseId: readiness.productionControl.releaseId,
    algorithmVersion: REPLAY_ALGORITHM_VERSION,
    readinessVersion: readiness.readinessVersion,
    supplierIds: readiness.selectedSupplierIds,
    scope: snapshot.scope,
    scopeRowCount: readiness.scope.totalWritableRows,
    fingerprint: readiness.fingerprint,
    stateFingerprint: readiness.stateFingerprint,
    includeCompletedBatches: true,
    includeFinalizedBales: false,
    issuedAt,
    expiresAt: issuedAt + REPAIR_TOKEN_TTL_MS,
  };
  return {
    dryRun: true,
    status: readiness.status,
    confirmationToken: signRepairToken(payload),
    expiresInMs: REPAIR_TOKEN_TTL_MS,
    readiness,
    frozenScope: snapshot.scope,
    frozenOptions: {
      includeCompletedBatches: true,
      includeFinalizedBales: false,
    },
    instructions:
      "Review the exact supplier/container/raw-stock/source/batch/bale scope, then apply before the token expires. Finalized or sold bales remain excluded.",
  };
}
