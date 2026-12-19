import type { ReplayWriteScope } from "./types";
import Decimal from "decimal.js";
import { pool } from "../../../db";
import {
  REPLAY_ALGORITHM_VERSION,
  StaleTokenError,
  type ReplayApplyParams,
  type ReplayApplyResult,
  type ReplayQueryExecutor,
} from "./types";
import { captureExactReplaySnapshot, type ExactReplaySnapshot } from "./exactSnapshot";
import { assertExactReplayNonCostInvariants, assertPersistedReplaySourceTotals } from "./exactInvariants";
import {
  lockExactHistoricalCostReplayV6Scope,
  scopeViolation,
  assertOne,
  assertSameIds,
} from "./lockExactHistoricalCostReplayV6Scope";

export interface ExactReplayCommitContext {
  before: ExactReplaySnapshot;
  after: ExactReplaySnapshot;
}

export async function applyExactHistoricalCostReplayV6(
  params: ReplayApplyParams & {
    tokenHash?: string;
    onCommit?: (
      client: ReplayQueryExecutor,
      result: ReplayApplyResult,
      snapshots: ExactReplayCommitContext
    ) => Promise<void>;
  }
): Promise<ReplayApplyResult> {
  const {
    companyId,
    supplierIds,
    includeCompletedBatches,
    includeFinalizedBales,
    expectedFingerprint,
    expectedScope,
    algorithmVersion,
    issuedByUserId,
  } = params;

  validateVersion(algorithmVersion, expectedScope);
  const { tokenHash, onCommit } = validateCommit(params.tokenHash, issuedByUserId, params.onCommit, supplierIds);

  const result: ReplayApplyResult = {
    suppliersApplied: 0,
    rawStockRowsUpdated: 0,
    sourcesUpdated: 0,
    batchesUpdated: 0,
    balesUpdated: 0,
    supplierRatesUpdated: 0,
    skippedSupplierIds: [],
  };

  const client = await pool.connect();
  const executor: ReplayQueryExecutor = client;
  try {
    const exactHistoricalCostReplayV6Scope = await lockExactHistoricalCostReplayV6Scope(client, {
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
      algorithmVersion: REPLAY_ALGORITHM_VERSION,
    });
    const { scope, publicScope, approvedSupplierIds, approvedSourceIds, approvedBatchIds, approvedBaleIds, before } =
      exactHistoricalCostReplayV6Scope;

    const sourceCorrections = scope._sourceCorrections ?? new Map();
    for (const sourceId of publicScope.sourceIdsToUpdate) {
      const correction = sourceCorrections.get(sourceId);
      if (!approvedSourceIds.has(sourceId) || !correction || !approvedBatchIds.has(correction.batchId)) {
        throw scopeViolation(`source ${sourceId} has no approved correction`);
      }
      const update = await client.query(
        `UPDATE factory_mix_batch_sources mbs
         SET cost_per_kg = $1,
             total_cost = $2
         FROM factory_mix_batches mb
         WHERE mbs.id = $3
           AND mbs.mix_batch_id = $4
           AND mb.id = mbs.mix_batch_id
           AND mb.company_id = $5`,
        [
          new Decimal(correction.expectedCostPerKg).toDecimalPlaces(6).toFixed(6),
          new Decimal(correction.expectedTotalCost).toDecimalPlaces(6).toFixed(6),
          sourceId,
          correction.batchId,
          companyId,
        ]
      );
      assertOne(update.rowCount, `source ${sourceId}`);
      result.sourcesUpdated += 1;
    }

    const correctionByBatchId = new Map(scope._batchCorrections.map((correction) => [correction.batchId, correction]));
    const applyBatchChanges = async () => {
      for (const batchId of publicScope.batchIdsToUpdate) {
        const correction = correctionByBatchId.get(batchId);
        if (!approvedBatchIds.has(batchId) || !correction) {
          throw scopeViolation(`batch ${batchId} has no approved correction`);
        }
        const update = await client.query(
          `UPDATE factory_mix_batches
         SET cost_per_kg = $1,
             total_cost = $2,
             updated_at = NOW()
         WHERE id = $3
           AND company_id = $4
           AND deleted_at IS NULL`,
          [
            new Decimal(correction.expectedCostPerKg).toDecimalPlaces(6).toFixed(6),
            new Decimal(correction.expectedTotalCost).toDecimalPlaces(6).toFixed(6),
            batchId,
            companyId,
          ]
        );
        assertOne(update.rowCount, `batch ${batchId}`);
        result.batchesUpdated += 1;
      }

      if (approvedBaleIds.length > 0) {
        const baleRows = await client.query<{
          id: number;
          mix_batch_id: number | null;
          weight_kg: string;
        }>(
          `SELECT id, mix_batch_id, weight_kg
         FROM factory_bales
         WHERE id = ANY($1)
           AND company_id = $2
           AND deleted_at IS NULL
         ORDER BY id`,
          [approvedBaleIds, companyId]
        );
        assertSameIds(
          approvedBaleIds,
          baleRows.rows.map((row) => row.id),
          "approved bale"
        );

        for (const bale of baleRows.rows) {
          if (bale.mix_batch_id == null || !approvedBatchIds.has(bale.mix_batch_id)) {
            throw scopeViolation(`bale ${bale.id} no longer belongs to an approved batch`);
          }
          const correction = correctionByBatchId.get(bale.mix_batch_id);
          if (!correction) throw scopeViolation(`missing correction for bale ${bale.id}`);
          const cost = new Decimal(correction.expectedCostPerKg);
          const update = await client.query(
            `UPDATE factory_bales
           SET cost_per_kg = $1,
               total_cost = $2,
               updated_at = NOW()
           WHERE id = $3
             AND company_id = $4
             AND mix_batch_id = $5
             AND deleted_at IS NULL`,
            [
              cost.toDecimalPlaces(6).toFixed(6),
              new Decimal(bale.weight_kg || "0").times(cost).toDecimalPlaces(6).toFixed(6),
              bale.id,
              companyId,
              bale.mix_batch_id,
            ]
          );
          assertOne(update.rowCount, `bale ${bale.id}`);
          result.balesUpdated += 1;
        }
      }
    };
    await applyBatchChanges();

    const supplierById = new Map(scope._safeSupplierRows.map((supplier) => [supplier.supplierId, supplier]));
    for (const supplierId of publicScope.supplierIds) {
      const supplier = supplierById.get(supplierId);
      if (!approvedSupplierIds.has(supplierId) || !supplier) {
        throw scopeViolation(`supplier ${supplierId} has no approved replay result`);
      }

      // Always persist the exact replay result — even a zero ending rate is a valid
      // approved outcome (supplier's stock is fully consumed). Only negative rates
      // indicate a calculation error.
      const expectedRate = new Decimal(supplier.endingExpectedRate).toDecimalPlaces(8);
      if (expectedRate.lt(0)) {
        throw scopeViolation(`supplier ${supplierId} produced a negative replay rate`);
      }
      const update = await client.query(
        `UPDATE factory_suppliers
         SET current_raw_material_cost_per_kg_usd = $1,
             updated_at = NOW()
         WHERE id = $2 AND company_id = $3`,
        [expectedRate.toFixed(8), supplierId, companyId]
      );
      assertOne(update.rowCount, `supplier ${supplierId}`);
      result.supplierRatesUpdated += 1;
      result.suppliersApplied += 1;
    }

    const after = await captureExactReplaySnapshot(executor, companyId, publicScope, approvedBaleIds);
    assertExactReplayNonCostInvariants(before, after);
    await assertPersistedReplaySourceTotals(executor, companyId, publicScope);

    await onCommit(executor, result, { before, after });
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  return result;
}

function validateCommit(
  tokenHash: string | undefined,
  issuedByUserId: string,
  onCommit:
    | ((client: ReplayQueryExecutor, result: ReplayApplyResult, snapshots: ExactReplayCommitContext) => Promise<void>)
    | undefined,
  supplierIds: number[]
) {
  if (!tokenHash || !issuedByUserId || !onCommit) {
    throw new StaleTokenError(
      "Historical Replay requires a one-use token plus atomic undo and audit persistence. Re-run Prepare through the protected route."
    );
  }
  if (supplierIds.length === 0) {
    throw new StaleTokenError("Historical Replay cannot apply an empty supplier scope. Re-run Prepare.");
  }
  return { tokenHash, onCommit };
}

function validateVersion(
  algorithmVersion: string,
  expectedScope: ReplayWriteScope | undefined
): asserts expectedScope is ReplayWriteScope {
  if (algorithmVersion !== REPLAY_ALGORITHM_VERSION) {
    throw new StaleTokenError(
      `Token algorithm version "${algorithmVersion}" does not match current engine "${REPLAY_ALGORITHM_VERSION}". Re-run Prepare.`
    );
  }
  if (!expectedScope) {
    throw new StaleTokenError("This token has no exact signed scope. Re-run Prepare Historical Replay.");
  }
}
