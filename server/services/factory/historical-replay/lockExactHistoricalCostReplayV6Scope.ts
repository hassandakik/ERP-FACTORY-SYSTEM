// Extracted from ./exactApplyFinal.ts
import Decimal from "decimal.js";
import { StaleTokenError, type ReplayApplyResult, type ReplayQueryExecutor } from "./types";
import { buildExactHistoricalReplayScopeInternal } from "./exactScope";
import { normalizeReplayWriteScope, replayWriteScopesEqual } from "./selectedScope";
import { computeReplayFingerprint, loadReplayAuthoritativeInputDigest } from "./fingerprint";
import { captureExactReplaySnapshot, lockExactReplayScopeRows, replayBaleIdsForScope } from "./exactSnapshot";
import { assertPhase5ReplayScopeSafe } from "./downstreamGate";
import type { PoolClient } from "pg";
import type { ReplayWriteScope } from "./types";

function sortNumbers(values: number[]): number[] {
  return [...new Set(values)].sort((left, right) => left - right);
}

export function scopeViolation(message: string): Error & { code: string } {
  return Object.assign(new Error(`HISTORICAL_REPLAY_SCOPE_VIOLATION: ${message}. Rolling back.`), {
    code: "HISTORICAL_REPLAY_SCOPE_VIOLATION",
  });
}

export function assertOne(rowCount: number | null | undefined, label: string): void {
  if (rowCount !== 1) {
    throw scopeViolation(`expected exactly one ${label} row, updated ${rowCount ?? 0}`);
  }
}

export function assertSameIds(expected: number[], actual: number[], label: string): void {
  if (JSON.stringify(sortNumbers(expected)) !== JSON.stringify(sortNumbers(actual))) {
    throw scopeViolation(`${label} rows no longer match the signed scope`);
  }
}

export async function lockExactHistoricalCostReplayV6Scope(
  client: PoolClient,
  {
    companyId,
    supplierIds,
    includeCompletedBatches,
    includeFinalizedBales,
    executor,
    expectedScope,
    expectedFingerprint,
    result,
    tokenHash,
    issuedByUserId,
    algorithmVersion,
  }: ReplayLockScope
) {
  await beginReplayTransaction(client, companyId);

  const scope = await buildExactHistoricalReplayScopeInternal({
    companyId,
    selectedSupplierIds: new Set(supplierIds),
    includeCompletedBatches,
    includeFinalizedBales,
    executor,
    lockRows: true,
  });
  const publicScope = normalizeReplayWriteScope(scope);
  const signedScope = normalizeReplayWriteScope(expectedScope);
  if (!replayWriteScopesEqual(signedScope, publicScope)) {
    throw new StaleTokenError(
      "Stale token — exact supplier/container/raw-stock/source/batch/bale scope changed since Prepare."
    );
  }

  const authoritative = await loadReplayAuthoritativeInputDigest(executor, companyId);
  Object.assign(scope._fullPreview, {
    authoritativeInputDigest: authoritative.digest,
    authoritativeInputCounts: authoritative.counts,
  });
  const freshFingerprint = computeReplayFingerprint(
    companyId,
    supplierIds,
    scope._fullPreview,
    { includeCompletedBatches, includeFinalizedBales },
    publicScope
  );
  if (freshFingerprint !== expectedFingerprint) {
    throw new StaleTokenError("Stale token — authoritative replay inputs changed since Prepare. Re-run the preview.");
  }

  result.skippedSupplierIds = supplierIds.filter((id) => !publicScope.supplierIds.includes(id));
  if (publicScope.supplierIds.length === 0) {
    throw new StaleTokenError("No selected supplier remains safe under the locked replay snapshot. Re-run Prepare.");
  }

  // Phase 5: hard fail closed on unlinked consumed mixes, protected sales,
  // and perpetual inventory GL changes with no atomic matching journal.
  // Evaluate under SERIALIZABLE and before token consumption or any write.
  await assertPhase5ReplayScopeSafe(executor, companyId, publicScope);

  const consumed = await client.query(
    `INSERT INTO factory_replay_consumed_tokens
         (token_hash, company_id, user_id, replay_algorithm_version, scope_fingerprint)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (token_hash) DO NOTHING`,
    [tokenHash, companyId, issuedByUserId, algorithmVersion, expectedFingerprint]
  );
  if (consumed.rowCount !== 1) {
    throw new StaleTokenError("This confirmation token has already been used. Re-run Prepare Historical Replay.");
  }

  const approvedSupplierIds = new Set(publicScope.supplierIds);
  const approvedContainerIds = new Set(publicScope.containerIdsToUpdate);
  const approvedRawStockIds = new Set(publicScope.rawStockIdsToUpdate);
  const approvedSourceIds = new Set(publicScope.sourceIdsToUpdate);
  const approvedBatchIds = new Set(publicScope.batchIdsToUpdate);
  const approvedBaleIds = replayBaleIdsForScope(publicScope, includeFinalizedBales);

  await lockExactReplayScopeRows(executor, companyId, publicScope, approvedBaleIds);
  const before = await captureExactReplaySnapshot(executor, companyId, publicScope, approvedBaleIds);
  assertSameIds(
    publicScope.containerIdsToUpdate,
    before.containers.map((row) => row.id),
    "container snapshot"
  );
  assertSameIds(
    publicScope.rawStockIdsToUpdate,
    before.rawStockRows.map((row) => row.id),
    "raw-stock snapshot"
  );
  assertSameIds(
    publicScope.sourceIdsToUpdate,
    before.mixBatchSources.map((row) => row.id),
    "source snapshot"
  );
  assertSameIds(
    publicScope.batchIdsToUpdate,
    before.mixBatches.map((row) => row.id),
    "batch snapshot"
  );
  assertSameIds(
    approvedBaleIds,
    before.bales.map((row) => row.id),
    "bale snapshot"
  );
  assertSameIds(
    publicScope.supplierIds,
    before.suppliers.map((row) => row.id),
    "supplier snapshot"
  );

  for (const rawStockId of publicScope.rawStockIdsToUpdate) {
    if (!approvedRawStockIds.has(rawStockId)) throw scopeViolation(`unapproved raw-stock ${rawStockId}`);
    const containerId = scope._rawStockIdToContainer.get(rawStockId);
    const canonicalRate = containerId == null ? undefined : scope._canonicalRateByContainer.get(containerId);
    if (containerId == null || canonicalRate == null) {
      throw scopeViolation(`raw-stock ${rawStockId} has no approved canonical rate`);
    }
    const update = await client.query(
      `UPDATE factory_raw_stock
         SET cost_per_kg_usd = $1
         WHERE id = $2
           AND company_id = $3
           AND container_id = $4
           AND deleted_at IS NULL`,
      [new Decimal(canonicalRate).toDecimalPlaces(6).toFixed(6), rawStockId, companyId, containerId]
    );
    assertOne(update.rowCount, `raw-stock ${rawStockId}`);
    result.rawStockRowsUpdated += 1;
  }
  for (const containerId of publicScope.containerIdsToUpdate) {
    const rate = scope._canonicalRateByContainer.get(containerId);
    const total = scope._canonicalTotalUsdByContainer.get(containerId);
    const { canonicalRate, canonicalTotalUsd } = approvedCost(approvedContainerIds, containerId, rate, total);
    const update = await client.query(
      `UPDATE factory_containers
         SET rate_per_kg_usd = $1,
             final_payable_amount_usd = $2,
             updated_at = NOW()
         WHERE id = $3
           AND company_id = $4
           AND supplier_id = ANY($5)
           AND deleted_at IS NULL`,
      [
        new Decimal(canonicalRate).toDecimalPlaces(6).toFixed(6),
        new Decimal(canonicalTotalUsd).toDecimalPlaces(6).toFixed(6),
        containerId,
        companyId,
        sortNumbers([...approvedSupplierIds]),
      ]
    );
    assertOne(update.rowCount, `container ${containerId}`);
  }
  return { scope, publicScope, approvedSupplierIds, approvedSourceIds, approvedBatchIds, approvedBaleIds, before };
}

type ReplayLockScope = {
  companyId: number;
  supplierIds: number[];
  includeCompletedBatches: boolean;
  includeFinalizedBales: boolean;
  executor: ReplayQueryExecutor;
  expectedScope: ReplayWriteScope;
  expectedFingerprint: string;
  result: ReplayApplyResult;
  tokenHash: string;
  issuedByUserId: string;
  algorithmVersion: "HISTORICAL_COST_REPLAY_V7_INVENTORY_OWNERSHIP_FINAL";
};

async function beginReplayTransaction(client: PoolClient, companyId: number) {
  await client.query("BEGIN");
  await client.query("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE");
  await client.query("SELECT set_config('app.current_company_id', $1, true)", [String(companyId)]);
  await client.query(`SELECT pg_advisory_xact_lock(9003, $1)`, [companyId]);
}

function approvedCost(
  approvedContainerIds: Set<number>,
  containerId: number,
  canonicalRate: number | undefined,
  canonicalTotalUsd: number | undefined
) {
  if (!approvedContainerIds.has(containerId) || canonicalRate == null || canonicalTotalUsd == null) {
    throw scopeViolation(`container ${containerId} has no approved canonical result`);
  }
  return { canonicalRate, canonicalTotalUsd };
}
